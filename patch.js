// Forces landscape and full screen in the generated native projects, and applies the version, icon and launch image.
const fs = require('fs'), path = require('path');
const VERSION = '4.1.9', BUILD = 419;
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
function copy(from, to) { fs.copyFileSync(from, to); console.log('wrote ' + to); }
function edit(file, fn) {
  const before = fs.readFileSync(file, 'utf8'), after = fn(before);
  if (after === before) throw new Error('Nothing changed in ' + file);
  fs.writeFileSync(file, after);
  console.log('patched ' + file);
}
const target = process.argv[2];
if (target === 'android') {
  edit('android/app/src/main/AndroidManifest.xml', s => s.replace('<activity', '<activity\n            android:screenOrientation="sensorLandscape"'));
  edit('android/app/build.gradle', s => s.replace(/versionCode \d+/, 'versionCode ' + BUILD).replace(/versionName "[^"]*"/, 'versionName "' + VERSION + '"'));
  const res = 'android/app/src/main/res';
  for (const dpi of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
    copy(`assets/ic_launcher-${dpi}.png`, `${res}/mipmap-${dpi}/ic_launcher.png`);
    copy(`assets/ic_round-${dpi}.png`, `${res}/mipmap-${dpi}/ic_launcher_round.png`);
    copy(`assets/ic_foreground-${dpi}.png`, `${res}/mipmap-${dpi}/ic_launcher_foreground.png`);
  }
  edit(`${res}/values/ic_launcher_background.xml`, s => s.replace(/#[0-9A-Fa-f]{6,8}/, '#0A1A36'));
  // launch image: one JPEG replaces the template's per-density PNGs
  const splashes = walk(res).filter(f => path.basename(f) === 'splash.png');
  if (!splashes.length) throw new Error('No Android splash images found');
  splashes.forEach(f => fs.rmSync(f));
  fs.mkdirSync(`${res}/drawable-nodpi`, { recursive: true });
  copy('assets/splash-android.jpg', `${res}/drawable-nodpi/splash.jpg`);
  edit(`${res}/values/styles.xml`, s => s.replace(/(<item name="android:background">@drawable\/splash<\/item>)/, '$1\n        <item name="windowSplashScreenBackground">#0A1A36</item>'));
} else if (target === 'ios') {
  edit('ios/App/App/Info.plist', s => {
    const land = '\n\t<array>\n\t\t<string>UIInterfaceOrientationLandscapeLeft</string>\n\t\t<string>UIInterfaceOrientationLandscapeRight</string>\n\t</array>';
    s = s.replace(/(<key>UISupportedInterfaceOrientations(~ipad)?<\/key>)\s*<array>[\s\S]*?<\/array>/g, (m, key) => key + land);
    for (const key of ['UIRequiresFullScreen', 'UIStatusBarHidden', 'UIViewControllerBasedStatusBarAppearance']) {
      s = s.replace(new RegExp('\\s*<key>' + key + '</key>\\s*<(true|false)\\s*/>'), '');
      s = s.replace(/<\/dict>\s*<\/plist>/, '\t<key>' + key + '</key>\n\t<true/>\n</dict>\n</plist>');
    }
    return s;
  });
  edit('ios/App/App.xcodeproj/project.pbxproj', s => s.replace(/MARKETING_VERSION = [^;]+;/g, 'MARKETING_VERSION = ' + VERSION + ';').replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, 'CURRENT_PROJECT_VERSION = ' + BUILD + ';'));
  const cat = 'ios/App/App/Assets.xcassets';
  const icons = fs.readdirSync(`${cat}/AppIcon.appiconset`).filter(f => f.endsWith('.png'));
  if (!icons.length) throw new Error('No iOS icon to replace');
  icons.forEach(f => copy('assets/icon-1024.png', `${cat}/AppIcon.appiconset/${f}`));
  const splash = `${cat}/Splash.imageset`;
  const old = fs.readdirSync(splash).filter(f => f.endsWith('.png'));
  if (!old.length) throw new Error('No iOS splash images found');
  old.forEach(f => fs.rmSync(`${splash}/${f}`));
  copy('assets/splash-ios.jpg', `${splash}/splash.jpg`);
  fs.writeFileSync(`${splash}/Contents.json`, JSON.stringify({ images: [{ idiom: 'universal', filename: 'splash.jpg' }], info: { author: 'xcode', version: 1 } }, null, 2));
} else throw new Error('Usage: node patch.js android|ios');
