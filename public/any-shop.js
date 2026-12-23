// Phone app only: turns the stand-in shop page into the page of the shop in the address
// (/queue/<shop>/ or /try/<shop>/), for shops added since this copy of the app was made.
(function () {
  var m = /^\/(?:queue|try)\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?/.exec(location.pathname);
  if (!m || m[1] === 'any-shop') return;
  document.querySelectorAll('*').forEach(function (el) {
    for (var i = 0; i < el.attributes.length; i++) {
      var a = el.attributes[i];
      if (a.value.indexOf('any-shop') >= 0 && el.tagName !== 'SCRIPT') el.setAttribute(a.name, a.value.split('any-shop').join(m[1]));
    }
  });
})();
