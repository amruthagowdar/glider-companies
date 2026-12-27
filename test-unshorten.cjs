const cp = require('child_process');

function unshorten(url) {
  return new Promise((resolve) => {
    // 1. Try curl.exe -I (Windows native curl follows or gets headers instantly)
    cp.exec(`curl.exe -I -s "${url}"`, (err, stdout) => {
      if (!err && stdout) {
        const match = stdout.match(/location:\s*([^\r\n]+)/i);
        if (match && match[1]) {
          return resolve(match[1].trim());
        }
      }

      // 2. Fallback to curl.exe -L effective url
      cp.exec(`curl.exe -L -s -o NUL -w "%{url_effective}" "${url}"`, (err2, stdout2) => {
        if (!err2 && stdout2) {
          return resolve(stdout2.trim());
        }
        resolve(null);
      });
    });
  });
}

(async () => {
  const result = await unshorten('https://maps.app.goo.gl/E1NwuYnPPR5VKj3RA?g_st=ac');
  console.log('UNSHORTEN RESULT:', result);
})();
