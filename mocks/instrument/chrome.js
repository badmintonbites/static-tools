(function () {
  var toggle = document.querySelector("[data-tools]");
  var sheet = document.getElementById("tools-sheet");
  if (toggle && sheet) {
    toggle.addEventListener("click", function () {
      var open = !sheet.classList.contains("is-on");
      sheet.classList.toggle("is-on", open);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  var paste = document.getElementById("home-paste");
  var suggest = document.getElementById("home-suggest");
  var sample = document.getElementById("home-sample");
  if (paste && suggest) {
    var sync = function () {
      suggest.classList.toggle("is-on", paste.value.trim().length > 0);
    };
    paste.addEventListener("input", sync);
    if (sample) {
      sample.addEventListener("click", function () {
        paste.value =
          "**Launch notes**[1]\n\nShip Friday. Keep the demo quiet.\n\n- Draft the customer email\n- Cut the extra slides";
        sync();
        paste.focus();
      });
    }
  }

  document.querySelectorAll("[data-copy]").forEach(function (button) {
    button.addEventListener("click", function () {
      button.textContent = "Copied";
    });
  });
})();
