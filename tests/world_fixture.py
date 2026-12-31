#!/usr/bin/env python3
"""Runs tools/world.py on a small made-up input (no network): python3 tests/world_fixture.py <workdir>
The loader test (tests/global.test.js) reads what it produces."""
import json, math, os, sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools'))
import world  # noqa: E402


def height(lat, lon):
    """1000 m everywhere, plus a 4000 m ridge along 39 N."""
    return 1000 + 3000 * np.exp(-((lat - 39.0) / 0.3) ** 2)


def square(x0, y0, x1, y1):
    return [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]]


def feature(geometry_type, coordinates, **props):
    return {'type': 'Feature', 'properties': props, 'geometry': {'type': geometry_type, 'coordinates': coordinates}}


def build(work):
    cache, out = os.path.join(work, 'cache'), os.path.join(work, 'out')
    os.makedirs(os.path.join(cache, 'tiles'), exist_ok=True)
    n = 1 << world.Z
    size = 256 * n
    # the tiles under the block 60..75 E, 30..45 N
    tx0, tx1 = int((59.9 + 180) / 360 * n), int((75.1 + 180) / 360 * n)
    merc = lambda lat: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    for tx in range(tx0, tx1 + 1):
        for ty in range(merc(45.1), merc(29.9) + 1):
            px = (np.arange(256) + tx * 256 + 0.5) / size
            py = (np.arange(256) + ty * 256 + 0.5) / size
            lon = px * 360 - 180
            lat = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * py))))
            h = height(lat[:, None], lon[None, :]) * np.ones((256, 256)) + 32768
            rgb = np.stack([h // 256, h % 256, (h % 1) * 256], axis=2).astype(np.uint8)
            Image.fromarray(rgb).save(os.path.join(cache, 'tiles', '%d_%d_%d.png' % (world.Z, tx, ty)))
    marble = np.zeros((180, 360, 3), np.uint8)
    marble[:] = (190, 160, 110)
    Image.fromarray(marble).save(os.path.join(cache, 'marble.jpg'))

    def geo(name, features):
        with open(os.path.join(cache, name), 'w') as f:
            json.dump({'type': 'FeatureCollection', 'features': features}, f)
    geo('ne_10m_land.geojson', [feature('Polygon', square(61, 31, 74, 44))])
    geo('ne_10m_lakes.geojson', [feature('Polygon', square(64, 41, 65, 42))])
    geo('ne_10m_urban_areas.geojson', [feature('Polygon', square(68.6, 38.4, 69.0, 38.7))])
    geo('ne_10m_glaciated_areas.geojson', [feature('Polygon', square(72, 38.8, 73, 39.2))])
    geo('ne_10m_antarctic_ice_shelves_polys.geojson', [])
    geo('ne_10m_rivers_lake_centerlines.geojson', [feature('LineString', [[62, 33], [68, 37], [73, 43]])])
    geo('ne_50m_admin_0_countries.geojson', [feature('Polygon', square(67, 37, 75, 41), ISO_A2='TJ', NAME_EN='Tajikistan', NAME_RU='Таджикистан', CONTINENT='Asia', LABEL_X=71, LABEL_Y=39)])
    geo('ne_10m_populated_places.geojson', [feature('Point', [68.79, 38.56], NAME_EN='Dushanbe', NAME_RU='Душанбе', ISO_A2='TJ', POP_MAX=1000000, FEATURECLA='Admin-0 capital'),
                                             feature('Point', [-0.12, 51.5], NAME_EN='London', NAME_RU='Лондон', ISO_A2='GB', POP_MAX=8000000, FEATURECLA='Admin-0 capital')])

    def table(name, header, rows):
        with open(os.path.join(cache, name), 'w') as f:
            f.write(header + '\n' + ''.join(','.join(str(v) for v in r) + '\n' for r in rows))
    table('airports.csv', 'ident,type,name,latitude_deg,longitude_deg,elevation_ft,iso_country,municipality,scheduled_service,icao_code,gps_code,iata_code', [
        ('UTDD', 'large_airport', 'Dushanbe International', 38.5433, 68.825, 2575, 'TJ', 'Dushanbe', 'yes', 'UTDD', 'UTDD', 'DYU'),
        ('EGLL', 'large_airport', 'London Heathrow', 51.4706, -0.4619, 83, 'GB', 'London', 'yes', 'EGLL', 'EGLL', 'LHR'),
        ('NORW', 'medium_airport', 'No runway data', 40.0, 66.0, 100, 'UZ', 'X', 'yes', 'NORW', 'NORW', ''),
        ('STRP', 'small_airport', 'Private strip', 40.0, 67.0, 100, 'UZ', 'Y', 'no', '', '', '')])
    table('runways.csv', 'airport_ident,length_ft,width_ft,surface,lighted,closed,le_ident,le_latitude_deg,le_longitude_deg,le_heading_degT,he_latitude_deg,he_longitude_deg', [
        ('UTDD', 10171, 148, 'ASP', 1, 0, '09', 38.5422, 68.807, 87, 38.5446, 68.8428),
        ('EGLL', 12799, 164, 'ASP', 1, 0, '09L', 51.4775, -0.4933, 90, 51.4777, -0.4361),
        ('EGLL', 12008, 164, 'ASP', 1, 0, '09R', '', '', '', '', ''),
        ('EGLL', 9000, 164, 'ASP', 1, 1, '05', '', '', '', '', ''),
        ('STRP', 2000, 60, 'GRS', 0, 0, '18', '', '', '', '', '')])
    table('airport-frequencies.csv', 'airport_ident,type,frequency_mhz', [('UTDD', 'TWR', 118.1), ('EGLL', 'ATIS', 128.075), ('EGLL', 'TWR', 118.5), ('EGLL', 'UNIC', 250.0)])
    world.main([out, '--cache', cache, '--offline', '--region', '35,40,62,73'])
    return out


if __name__ == '__main__':
    build(sys.argv[1])
