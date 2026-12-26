// Forces landscape and full screen in the generated native projects.
const fs = require('fs');
function edit(file, fn) {
  const before = fs.readFileSync(file, 'utf8'), after = fn(before);
  if (after === before) throw new Error('Nothing changed in ' + file);
  fs.writeFileSync(file, after);
  console.log('patched ' + file);
}
const target = process.argv[2];
if (target === 'android') {
  edit('android/app/src/main/AndroidManifest.xml', s => s.replace('<activity', '<activity\n            android:screenOrientation="sensorLandscape"'));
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
} else throw new Error('Usage: node patch.js android|ios');
