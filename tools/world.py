#!/usr/bin/env python3
"""Builds the offline whole-Earth data of version 5.00 from open datasets (runs in CI, needs numpy + Pillow).

  python3 tools/world.py <outdir> [--cache DIR] [--offline] [--region lat0,lat1,lon0,lon1] [--no-checks]

Sources: Terrain Tiles (AWS open data: SRTM, GMTED, ETOPO ...), NASA Blue Marble (public domain),
Natural Earth (public domain), OurAirports (public domain). Nothing here is made up: what a source
does not have is left out.

Output:
  index.json            grid constants and the list of 15 degree blocks that contain land
  t/<x>_<y>.bin         gzip of: u32 header length, JSON vectors, Int16 heights (row deltas), RGB ground colour
  airports.json         airfields with their real runways and radio frequencies
  places.json           countries and cities
  borders.json          country outlines for the globe
  globe.jpg             small picture of the Earth for the globe map
"""
import argparse, csv, gzip, io, json, math, os, struct, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageDraw

Image.MAX_IMAGE_PIXELS = None

BLOCK = 15          # degrees
STEP = 0.025        # height grid, degrees (about 2.8 km north-south)
NH = int(round(BLOCK / STEP)) + 1
CSTEP = 0.1         # ground colour grid, degrees
NC = int(round(BLOCK / CSTEP)) + 1
QUANT = 4           # metres per height unit
SEA = -32768
Z = 7               # elevation tile zoom: 0.011 degrees per pixel at the equator

NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/'
OA = 'https://davidmegginson.github.io/ourairports-data/'
TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
MARBLE = [
    'https://eoimages.gsfc.nasa.gov/images/imagerecords/73000/73909/world.topo.bathy.200412.3x5400x2700.jpg',
    'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/december/world.topo.bathy.200412.3x5400x2700.jpg',
    'https://unpkg.com/three-globe@2.31.1/example/img/earth-blue-marble.jpg',
]


class Source:
    def __init__(self, cache, offline):
        self.cache, self.offline = cache, offline
        os.makedirs(cache, exist_ok=True)

    def get(self, name, urls, tries=4):
        path = os.path.join(self.cache, name)
        if os.path.exists(path):
            return path
        if self.offline:
            raise FileNotFoundError(path)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        last = None
        for url in ([urls] if isinstance(urls, str) else urls):
            for n in range(tries):
                try:
                    req = urllib.request.Request(url, headers={'User-Agent': 'flight-tajikistan-build'})
                    with urllib.request.urlopen(req, timeout=120) as r:
                        data = r.read()
                    with open(path + '.part', 'wb') as f:
                        f.write(data)
                    os.replace(path + '.part', path)
                    return path
                except Exception as e:  # noqa: BLE001 - retried, then reported
                    last = e
                    time.sleep(1 + 2 * n)
            print('     could not get %s: %s' % (url, last))
        raise RuntimeError('download failed: %s (%s)' % (name, last))


# ---------------------------------------------------------------- elevation tiles
class Elevation:
    """Terrarium tiles as one virtual web-mercator raster."""

    def __init__(self, src):
        self.src, self.mem, self.size = src, {}, 256 * (1 << Z)

    def fetch(self, keys):
        def one(k):
            x, y = k
            try:
                p = self.src.get('tiles/%d_%d_%d.png' % (Z, x, y), TILES.format(z=Z, x=x, y=y))
            except FileNotFoundError:
                return k, None
            a = np.asarray(Image.open(p).convert('RGB'), dtype=np.float32)
            return k, a[:, :, 0] * 256 + a[:, :, 1] + a[:, :, 2] / 256 - 32768
        need = [k for k in keys if k not in self.mem]
        with ThreadPoolExecutor(32) as pool:
            for k, a in pool.map(one, need):
                self.mem[k] = a

    def sample(self, lats, lons):
        """Bilinear heights on the grid lats x lons (1-D arrays)."""
        lat = np.clip(lats, -85.0, 85.0)
        py = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * self.size - 0.5
        px = (np.asarray(lons) + 180.0) / 360.0 * self.size - 0.5
        py = np.clip(py, 0, self.size - 1.001)
        x0, y0 = np.floor(px).astype(int), np.floor(py).astype(int)
        fx, fy = (px - x0).astype(np.float32), (py - y0).astype(np.float32)
        xs = np.unique(np.concatenate([x0 % self.size, (x0 + 1) % self.size]) // 256)
        ys = np.unique(np.concatenate([y0, y0 + 1]) // 256)
        keys = [(int(x), int(y)) for x in xs for y in ys]
        self.fetch(keys)
        # one array covering the needed tiles
        xi = {int(x): i for i, x in enumerate(xs)}
        yi = {int(y): j for j, y in enumerate(ys)}
        big = np.zeros((len(ys) * 256, len(xs) * 256), dtype=np.float32)
        for (x, y) in keys:
            a = self.mem.get((x, y))
            if a is not None:
                big[yi[y] * 256:(yi[y] + 1) * 256, xi[x] * 256:(xi[x] + 1) * 256] = a

        def index(v, table, n):
            v = v % n
            return np.array([table[int(t) // 256] * 256 + int(t) % 256 for t in v])
        ix0, ix1 = index(x0, xi, self.size), index(x0 + 1, xi, self.size)
        iy0, iy1 = index(y0, yi, self.size), index(np.minimum(y0 + 1, self.size - 1), yi, self.size)
        top = big[np.ix_(iy0, ix0)] * (1 - fx) + big[np.ix_(iy0, ix1)] * fx
        bot = big[np.ix_(iy1, ix0)] * (1 - fx) + big[np.ix_(iy1, ix1)] * fx
        return top * (1 - fy)[:, None] + bot * fy[:, None]


# ---------------------------------------------------------------- ice sheets
# The elevation tiles give the ground UNDER the Greenland and Antarctic ice. The top of the ice comes from
# NOAA ETOPO1 "Ice Surface" (free to use), fetched as two thinned subsets through ERDDAP.
ERDDAP = ['https://coastwatch.pfeg.noaa.gov/erddap/griddap/etopo180.csv?', 'https://cwcgom.aoml.noaa.gov/erddap/griddap/etopo180.csv?']
ICE_AREAS = [('greenland', 59.0, 84.0, 4, -74.0, -11.0, 6), ('antarctica', -90.0, -60.0, 6, -180.0, 180.0, 12)]


class IceSurface:
    def __init__(self, src):
        self.areas = []
        for name, lat0, lat1, slat, lon0, lon1, slon in ICE_AREAS:
            query = 'altitude%%5B(%s):%d:(%s)%%5D%%5B(%s):%d:(%s)%%5D' % (lat0, slat, lat1, lon0, slon, lon1)
            try:
                path = src.get('ice_%s.csv' % name, [u + query for u in ERDDAP])
            except FileNotFoundError:
                continue
            a = np.loadtxt(path, delimiter=',', skiprows=2, dtype=np.float64)
            lats, lons = np.unique(a[:, 0]), np.unique(a[:, 1])
            grid = np.zeros((len(lats), len(lons)), dtype=np.float32)
            grid[np.searchsorted(lats, a[:, 0]), np.searchsorted(lons, a[:, 1])] = a[:, 2]
            self.areas.append((lats, lons, grid))

    def apply(self, h, lats, lons):
        """Heights h (lats x lons) raised to the ice surface where that lies higher."""
        for alat, alon, grid in self.areas:
            yi = np.nonzero((lats >= alat[0]) & (lats <= alat[-1]))[0]
            xi = np.nonzero((lons >= alon[0]) & (lons <= alon[-1]))[0]
            if not len(yi) or not len(xi):
                continue
            fy = np.interp(lats[yi], alat, np.arange(len(alat)))
            fx = np.interp(lons[xi], alon, np.arange(len(alon)))
            y0 = np.minimum(fy.astype(int), len(alat) - 2)
            x0 = np.minimum(fx.astype(int), len(alon) - 2)
            ty, tx = (fy - y0)[:, None], fx - x0
            top = grid[np.ix_(y0, x0)] * (1 - tx) + grid[np.ix_(y0, x0 + 1)] * tx
            bot = grid[np.ix_(y0 + 1, x0)] * (1 - tx) + grid[np.ix_(y0 + 1, x0 + 1)] * tx
            sel = np.ix_(yi, xi)
            h[sel] = np.maximum(h[sel], top * (1 - ty) + bot * ty)
        return h


# ---------------------------------------------------------------- vectors
def load_geo(src, name):
    with open(src.get(name, NE + name), encoding='utf-8') as f:
        return json.load(f)['features']


def rings_of(g):
    if not g:
        return []
    if g['type'] == 'Polygon':
        return [g['coordinates']]
    if g['type'] == 'MultiPolygon':
        return g['coordinates']
    return []


def lines_of(g):
    if not g:
        return []
    if g['type'] == 'LineString':
        return [g['coordinates']]
    if g['type'] == 'MultiLineString':
        return g['coordinates']
    return []


def simplify(pts, tol):
    """Douglas-Peucker in degrees."""
    if len(pts) < 3:
        return pts
    a = np.asarray(pts, dtype=np.float64)
    keep = np.zeros(len(a), dtype=bool)
    keep[0] = keep[-1] = True
    stack = [(0, len(a) - 1)]
    while stack:
        i, j = stack.pop()
        if j - i < 2:
            continue
        seg = a[i + 1:j]
        d = a[j] - a[i]
        l2 = float(d @ d)
        t = np.clip((seg - a[i]) @ d / l2, 0, 1) if l2 else np.zeros(len(seg))
        e = seg - (a[i] + t[:, None] * d)
        dist = e[:, 0] ** 2 + e[:, 1] ** 2
        k = int(np.argmax(dist))
        if dist[k] > tol * tol:
            m = i + 1 + k
            keep[m] = True
            stack.append((i, m))
            stack.append((m, j))
    return [pts[i] for i in np.nonzero(keep)[0]]


def clip(ring, axis, limit, above):
    """One side of Sutherland-Hodgman: keep what is above (or below) the limit on one axis."""
    out = []
    n = len(ring)
    for i in range(n):
        p, q = ring[i], ring[(i + 1) % n]
        pin = p[axis] >= limit if above else p[axis] <= limit
        qin = q[axis] >= limit if above else q[axis] <= limit
        if pin:
            out.append(p)
        if pin != qin:
            t = (limit - p[axis]) / (q[axis] - p[axis])
            out.append([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
    return out


def split_ring(ring, size, emit, box=None):
    """Cuts a polygon ring into pieces on a size x size degree grid, halving so that the cost stays low."""
    if len(ring) < 3:
        return
    if box is None:
        a = np.asarray(ring)
        x0, y0 = a.min(axis=0)
        x1, y1 = a.max(axis=0)
        box = (int(math.floor(x0 / size)), int(math.floor(y0 / size)),
               int(math.floor((x1 - 1e-9) / size)), int(math.floor((y1 - 1e-9) / size)))
    i0, j0, i1, j1 = box
    if i0 >= i1 and j0 >= j1:
        emit(i0, j0, ring)
        return
    axis = 0 if i1 - i0 >= j1 - j0 else 1
    lo, hi = (i0, i1) if axis == 0 else (j0, j1)
    mid = (lo + hi + 1) // 2
    low = clip(ring, axis, mid * size, False)
    high = clip(ring, axis, mid * size, True)
    if axis == 0:
        split_ring(low, size, emit, (i0, j0, mid - 1, j1))
        split_ring(high, size, emit, (mid, j0, i1, j1))
    else:
        split_ring(low, size, emit, (i0, j0, i1, mid - 1))
        split_ring(high, size, emit, (i0, mid, i1, j1))


def encode_points(pts, ox, oy):
    """[lon, lat] list -> integer deltas of 0.001 degrees from the block corner: [x, y, dx, dy, ...]"""
    out, px, py = [], 0, 0
    for lon, lat in pts:
        x, y = int(round((lon - ox) * 1000)), int(round((lat - oy) * 1000))
        if out and x == px and y == py:
            continue
        out += [x - px, y - py]
        px, py = x, y
    return out


def block_of(lon, lat):
    return (int((lon + 180) // BLOCK) % (360 // BLOCK), min(180 // BLOCK - 1, max(0, int((lat + 90) // BLOCK))))


def gather_vectors(src):
    """vectors[(bx, by)] = {land: [...], lake: [...], river: [...], urban: [...], ice: [...]}"""
    vec = {}

    def slot(key, kind):
        return vec.setdefault(key, {}).setdefault(kind, [])

    def polygons(name, kind, tol, min_size):
        n = 0
        for f in load_geo(src, name):
            for poly in rings_of(f.get('geometry')):
                for h, ring in enumerate(poly):
                    a = np.asarray(ring)
                    if np.ptp(a[:, 0]) < min_size and np.ptp(a[:, 1]) < min_size:
                        continue
                    r = simplify(ring, tol)
                    if len(r) < 4:
                        continue
                    if r[0] == r[-1]:
                        r = r[:-1]

                    def emit(i, j, piece, hole=h > 0):
                        if len(piece) < 3:
                            return
                        key = block_of((i + 0.5) * 5 - 0.0, (j + 0.5) * 5)
                        ox, oy = key[0] * BLOCK - 180, key[1] * BLOCK - 90
                        pts = encode_points(piece, ox, oy)
                        if len(pts) >= 6:
                            slot(key, kind + ('_hole' if hole else '')).append(pts)
                    split_ring(r, 5, emit)
                    n += 1
        print('     %s: %d rings' % (name, n))

    polygons('ne_10m_land.geojson', 'land', 0.004, 0.01)
    polygons('ne_10m_lakes.geojson', 'lake', 0.004, 0.02)
    polygons('ne_10m_urban_areas.geojson', 'urban', 0.006, 0.03)
    polygons('ne_10m_glaciated_areas.geojson', 'ice', 0.008, 0.04)
    polygons('ne_10m_antarctic_ice_shelves_polys.geojson', 'ice', 0.02, 0.1)

    n = 0
    for f in load_geo(src, 'ne_10m_rivers_lake_centerlines.geojson'):
        for line in lines_of(f.get('geometry')):
            line = simplify(line, 0.004)
            # cut at block edges
            part, cur = [], None
            for p in line:
                key = block_of(p[0], p[1])
                if key != cur and part:
                    if len(part) > 1:
                        part.append(p)
                        ox, oy = cur[0] * BLOCK - 180, cur[1] * BLOCK - 90
                        slot(cur, 'river').append(encode_points(part, ox, oy))
                    part = []
                cur = key
                part.append(p)
            if len(part) > 1:
                ox, oy = cur[0] * BLOCK - 180, cur[1] * BLOCK - 90
                slot(cur, 'river').append(encode_points(part, ox, oy))
            n += 1
    print('     rivers: %d lines' % n)
    return vec


def land_mask(vec, ox, oy, n, step):
    """Which grid points are land, from the clipped coast polygons."""
    scale = 2  # draw at twice the resolution, then look at the grid points
    size = (n - 1) * scale + 1
    im = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(im)
    for kind, fill in (('land', 1), ('land_hole', 0)):
        for enc in vec.get(kind, []):
            x = y = 0
            pts = []
            for i in range(0, len(enc), 2):
                x += enc[i]
                y += enc[i + 1]
                pts.append((x / 1000 / step * scale, y / 1000 / step * scale))
            d.polygon(pts, fill=fill, outline=fill)
    return np.asarray(im, dtype=np.uint8)[::scale, ::scale].astype(bool)


def pack_block(vec, h, mask, rgb):
    """h: metres, south row first; mask: land; rgb: NC x NC x 3."""
    q = np.clip(np.round(h / QUANT), -32000, 32000).astype(np.int32)
    q[~mask] = SEA
    delta = q.copy()
    delta[:, 1:] -= q[:, :-1]
    head = json.dumps(vec, separators=(',', ':')).encode()
    if len(head) % 2:
        head += b' '
    raw = struct.pack('<I', len(head)) + head + delta.astype(np.uint16).astype('<u2').tobytes() + rgb.astype(np.uint8).tobytes()
    return gzip.compress(raw, 9, mtime=0)


def build_blocks(src, out, vec, marble, region):
    elev = Elevation(src)
    ice = IceSurface(src)
    mw, mh = marble.size
    pix = np.asarray(marble, dtype=np.float32)
    os.makedirs(os.path.join(out, 't'), exist_ok=True)
    blocks, total = [], 0
    for by in range(180 // BLOCK):
        lat0 = by * BLOCK - 90
        for bx in range(360 // BLOCK):
            lon0 = bx * BLOCK - 180
            if region and (lat0 + BLOCK <= region[0] or lat0 >= region[1] or lon0 + BLOCK <= region[2] or lon0 >= region[3]):
                continue
            v = vec.get((bx, by))
            if not v or 'land' not in v:
                continue
            mask = land_mask(v, lon0, lat0, NH, STEP)
            if not mask.any():
                continue
            lats = lat0 + np.arange(NH) * STEP
            lons = lon0 + np.arange(NH) * STEP
            # average of four samples inside each grid cell, so that ridges do not alias
            h = sum(elev.sample(lats + a * STEP, lons + b * STEP) for a in (-0.25, 0.25) for b in (-0.25, 0.25)) / 4
            h = ice.apply(h, lats, lons)
            clat = lat0 + np.arange(NC) * CSTEP
            clon = lon0 + np.arange(NC) * CSTEP
            cx = np.clip(((clon + 180) / 360 * mw - 0.5).round().astype(int), 0, mw - 1)
            cy = np.clip(((90 - clat) / 180 * mh - 0.5).round().astype(int), 0, mh - 1)
            rgb = pix[np.ix_(cy, cx)]
            data = pack_block(v, h, mask, rgb)
            with open(os.path.join(out, 't', '%d_%d.bin' % (bx, by)), 'wb') as f:
                f.write(data)
            blocks.append('%d_%d' % (bx, by))
            total += len(data)
        elev.mem.clear()  # one band of blocks at a time keeps memory small
        print('     band %d..%d done, %d blocks, %.1f MB' % (lat0, lat0 + BLOCK, len(blocks), total / 1e6), flush=True)
    return blocks


# ---------------------------------------------------------------- airports
def fnum(v):
    try:
        x = float(v)
        return x if math.isfinite(x) else None
    except (TypeError, ValueError):
        return None


def runway_of(r, alat, alon):
    """[lat1, lon1, lat2, lon2, length m, width m, paved, lit] from one OurAirports runway row, or None."""
    if r.get('closed') == '1':
        return None
    length = fnum(r.get('length_ft'))
    if not length or length < 1000:
        return None
    length *= 0.3048
    width = (fnum(r.get('width_ft')) or 100) * 0.3048
    lat1, lon1 = fnum(r.get('le_latitude_deg')), fnum(r.get('le_longitude_deg'))
    lat2, lon2 = fnum(r.get('he_latitude_deg')), fnum(r.get('he_longitude_deg'))
    ok = lambda a, o: a is not None and o is not None and abs(a - alat) < 0.15 and abs((o - alon + 540) % 360 - 180) < 0.3
    if not (ok(lat1, lon1) and ok(lat2, lon2)):
        hdg = fnum(r.get('le_heading_degT'))
        if hdg is None:
            ident = ''.join(ch for ch in (r.get('le_ident') or '')[:2] if ch.isdigit())
            if not ident:
                return None  # direction unknown: better no runway than an invented one
            hdg = int(ident) * 10
        dlat = math.cos(math.radians(hdg)) * length / 2 / 110950
        dlon = math.sin(math.radians(hdg)) * length / 2 / (111320 * max(0.05, math.cos(math.radians(alat))))
        lat1, lon1, lat2, lon2 = alat - dlat, alon - dlon, alat + dlat, alon + dlon
    surface = (r.get('surface') or '').upper()
    paved = 1 if any(s in surface for s in ('ASP', 'CON', 'PEM', 'BIT', 'PAVED', 'TAR', 'MAC')) else 0
    return [round(lat1, 5), round(lon1, 5), round(lat2, 5), round(lon2, 5), int(round(length)), int(round(width)), paved, 1 if r.get('lighted') == '1' else 0]


def read_csv(path):
    with open(path, encoding='utf-8', newline='') as f:
        return list(csv.DictReader(f))


FREQ = {'TWR': 'TWR', 'TOWER': 'TWR', 'GND': 'GND', 'GROUND': 'GND', 'APP': 'APP', 'APPROACH': 'APP', 'DEP': 'DEP', 'ATIS': 'ATIS', 'CLD': 'CLD', 'CLNC': 'CLD'}


def build_airports(src, out):
    airports = read_csv(src.get('airports.csv', OA + 'airports.csv'))
    runways, freqs = {}, {}
    for r in read_csv(src.get('runways.csv', OA + 'runways.csv')):
        runways.setdefault(r['airport_ident'], []).append(r)
    for r in read_csv(src.get('airport-frequencies.csv', OA + 'airport-frequencies.csv')):
        t, mhz = FREQ.get((r.get('type') or '').upper()), fnum(r.get('frequency_mhz'))
        if t and mhz and 108 <= mhz <= 137:
            freqs.setdefault(r['airport_ident'], {}).setdefault(t, round(mhz, 3))
    out_list = []
    size_of = {'large_airport': 2, 'medium_airport': 1, 'small_airport': 0}
    for a in airports:
        size = size_of.get(a.get('type'))
        if size is None:
            continue
        ident, cc = a['ident'], a.get('iso_country', '')
        sched = a.get('scheduled_service') == 'yes'
        if size == 0 and not (sched or cc in ('TJ', 'GL')):
            continue
        lat, lon = fnum(a.get('latitude_deg')), fnum(a.get('longitude_deg'))
        if lat is None or lon is None:
            continue
        rw = [x for x in (runway_of(r, lat, lon) for r in runways.get(ident, [])) if x]
        if not rw:
            continue
        rw.sort(key=lambda x: (-x[6], -x[4]))  # paved first, then longest
        elev = fnum(a.get('elevation_ft'))
        icao = a.get('icao_code') or a.get('gps_code') or ident
        out_list.append([ident, icao, a.get('iata_code') or '', a.get('name', ''), a.get('municipality', ''), cc,
                         round(lat, 5), round(lon, 5), None if elev is None else int(round(elev * 0.3048)),
                         size, 1 if sched else 0, rw[:6], freqs.get(ident, {})])
    out_list.sort(key=lambda a: (-a[9], a[0]))
    with open(os.path.join(out, 'airports.json'), 'w', encoding='utf-8') as f:
        json.dump(out_list, f, ensure_ascii=False, separators=(',', ':'))
    print('     airports with real runways: %d' % len(out_list))
    return out_list


# ---------------------------------------------------------------- places and borders
def prop(p, *names):
    for n in names:
        for k in (n, n.upper(), n.lower()):
            if p.get(k) not in (None, '', '-99', -99):
                return p[k]
    return ''


def build_places(src, out):
    countries, borders = {}, []
    for f in load_geo(src, 'ne_50m_admin_0_countries.geojson'):
        p = f['properties']
        code = prop(p, 'ISO_A2_EH', 'ISO_A2', 'WB_A2') or prop(p, 'ADM0_A3')
        polys = rings_of(f.get('geometry'))
        big = max((poly[0] for poly in polys), key=len, default=None)
        lon, lat = prop(p, 'LABEL_X'), prop(p, 'LABEL_Y')
        if (lon == '' or lat == '') and big:
            lon, lat = sum(q[0] for q in big) / len(big), sum(q[1] for q in big) / len(big)
        countries[code] = [prop(p, 'NAME_EN', 'NAME', 'ADMIN'), prop(p, 'NAME_RU', 'NAME_EN', 'NAME'), round(float(lat), 2), round(float(lon), 2), prop(p, 'CONTINENT')]
        for poly in polys:
            r = simplify(poly[0], 0.08)
            if len(r) >= 4:
                borders.append([[round(q[0], 2), round(q[1], 2)] for q in r])
    cities = []
    for f in load_geo(src, 'ne_10m_populated_places.geojson'):
        p, g = f['properties'], f['geometry']
        lon, lat = g['coordinates'][:2]
        cities.append([prop(p, 'NAME_EN', 'NAME'), prop(p, 'NAME_RU', 'NAME_EN', 'NAME'), prop(p, 'ISO_A2'), round(lat, 4), round(lon, 4),
                       int(prop(p, 'POP_MAX') or 0), 1 if str(prop(p, 'FEATURECLA')).startswith('Admin-0 capital') else 0])
    cities.sort(key=lambda c: -c[5])
    with open(os.path.join(out, 'places.json'), 'w', encoding='utf-8') as f:
        json.dump({'countries': countries, 'cities': cities}, f, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(out, 'borders.json'), 'w', encoding='utf-8') as f:
        json.dump(borders, f, separators=(',', ':'))
    print('     countries: %d, cities: %d' % (len(countries), len(cities)))


# ---------------------------------------------------------------- reading back and checking
def read_block(out, bx, by):
    with gzip.open(os.path.join(out, 't', '%d_%d.bin' % (bx, by)), 'rb') as f:
        raw = f.read()
    n = struct.unpack_from('<I', raw)[0]
    vec = json.loads(raw[4:4 + n])
    d = np.frombuffer(raw, dtype='<u2', count=NH * NH, offset=4 + n).reshape(NH, NH)
    q = np.cumsum(d.astype(np.uint64), axis=1).astype(np.uint16).astype(np.int16)
    rgb = np.frombuffer(raw, dtype=np.uint8, count=NC * NC * 3, offset=4 + n + NH * NH * 2).reshape(NC, NC, 3)
    return vec, q, rgb


def probe(out, lat, lon, radius=0):
    """(height in metres or None for sea, colour); radius: highest point within that many degrees."""
    bx, by = block_of(lon, lat)
    try:
        _, q, rgb = read_block(out, bx, by)
    except FileNotFoundError:
        return None, None
    ox, oy = bx * BLOCK - 180, by * BLOCK - 90
    j, i = int(round((lat - oy) / STEP)), int(round((lon - ox) / STEP))
    r = int(round(radius / STEP))
    area = q[max(0, j - r):j + r + 1, max(0, i - r):i + r + 1]
    v = int(area.max())
    c = rgb[int(round((lat - oy) / CSTEP)), int(round((lon - ox) / CSTEP))]
    return (None if v == SEA else v * QUANT), [int(x) for x in c]


def check(out, airports):
    problems = []

    def ok(cond, what):
        print(('ok   ' if cond else 'FAIL ') + what)
        if not cond:
            problems.append(what)
    for name, lat, lon, radius, lo, hi in [
            ('Everest', 27.988, 86.925, 0.15, 7600, 8900), ('Mont Blanc', 45.833, 6.865, 0.1, 3700, 4850),
            ('Kilimanjaro', -3.067, 37.355, 0.1, 5000, 5950), ('Aconcagua', -32.653, -70.011, 0.1, 5600, 7000),
            ('Greenland ice sheet', 72.5, -38.5, 0, 2700, 3400), ('Ismoil Somoni peak', 38.943, 72.016, 0.1, 6500, 7600),
            ('Dead Sea shore', 31.5, 35.45, 0, -480, -300), ('Dushanbe', 38.56, 68.787, 0, 650, 1000), ('London', 51.507, -0.128, 0, -10, 120),
            ('Sahara', 23.0, 10.0, 0, 300, 1500), ('Australian interior', -25.0, 134.0, 0, 200, 900), ('Antarctica', -78.0, 90.0, 0, 2500, 4200)]:
        h, _ = probe(out, lat, lon, radius)
        ok(h is not None and lo <= h <= hi, '%s: %s m' % (name, h))
    for name, lat, lon in [('mid Pacific', 0.0, -140.0), ('mid Atlantic', 30.0, -40.0), ('Caspian Sea', 41.8, 50.6)]:
        h, _ = probe(out, lat, lon)
        print('     %s: %s' % (name, h))
    ok(probe(out, 30.0, -40.0)[0] is None and probe(out, 0.0, -140.0)[0] is None, 'the open ocean is sea')
    c = probe(out, 23.0, 10.0)[1]
    ok(c and c[0] > c[2] + 25 and c[0] > 100, 'the Sahara is sand coloured: %s' % c)
    c = probe(out, -4.0, -65.0)[1]
    ok(c and c[1] >= c[0] and c[0] < 110, 'the Amazon is green: %s' % c)
    c = probe(out, 72.5, -38.5)[1]
    ok(c and min(c) > 170, 'the Greenland ice is white: %s' % c)
    by_ident = {a[0]: a for a in airports}
    ok(len(airports) > 4000, 'airports: %d' % len(airports))
    for ident, runways, length in [('UTDD', 1, 2800), ('EGLL', 2, 3500), ('LFPG', 4, 2500), ('EDDF', 3, 3800), ('OMDB', 2, 3900), ('KJFK', 4, 2400),
                                   ('RJTT', 3, 2400), ('YSSY', 3, 2400), ('BGGH', 1, 1800), ('BGSF', 1, 2500), ('FACT', 1, 3000), ('HKJK', 1, 4000)]:
        a = by_ident.get(ident)
        ok(bool(a) and len(a[11]) >= runways and max(r[4] for r in a[11]) >= length, '%s: %s' % (ident, a and [r[4] for r in a[11]]))
    total = sum(os.path.getsize(os.path.join(out, 't', f)) for f in os.listdir(os.path.join(out, 't')))
    ok(total < 90e6, 'terrain blocks: %.1f MB' % (total / 1e6))
    return problems


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('out')
    ap.add_argument('--cache', default='world-cache')
    ap.add_argument('--offline', action='store_true')
    ap.add_argument('--region')
    ap.add_argument('--no-checks', action='store_true')
    args = ap.parse_args(argv)
    region = [float(x) for x in args.region.split(',')] if args.region else None
    src = Source(args.cache, args.offline)
    os.makedirs(args.out, exist_ok=True)
    marble = Image.open(src.get('marble.jpg', MARBLE)).convert('RGB')
    marble.resize((2048, 1024), Image.LANCZOS).save(os.path.join(args.out, 'globe.jpg'), quality=82)
    airports = build_airports(src, args.out)
    build_places(src, args.out)
    vec = gather_vectors(src)
    blocks = build_blocks(src, args.out, vec, marble, region)
    with open(os.path.join(args.out, 'index.json'), 'w') as f:
        json.dump({'v': 1, 'block': BLOCK, 'step': STEP, 'cstep': CSTEP, 'quant': QUANT, 'blocks': blocks}, f, separators=(',', ':'))
    if not args.no_checks and not region:
        if check(args.out, airports):
            sys.exit(1)


if __name__ == '__main__':
    main()
