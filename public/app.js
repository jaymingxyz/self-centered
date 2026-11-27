// Small progressive enhancements. Every page works without this file:
// forms post normally and charts are readable as plain SVG.
(function () {
  'use strict';

  var SCROLL_KEY = 'sc-scroll';

  // Confirm destructive actions, and remember the scroll position for small
  // forms (checkboxes, progress) that post and come straight back.
  document.addEventListener('submit', function (event) {
    var form = event.target;
    var message = form.getAttribute('data-confirm');
    if (message && !window.confirm(message)) {
      event.preventDefault();
      return;
    }
    if (form.hasAttribute('data-keep-scroll')) {
      try {
        sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ path: location.pathname, y: window.scrollY }));
      } catch (e) {
        // Storage can be unavailable (private mode); losing scroll is fine.
      }
    }
  });

  try {
    var saved = JSON.parse(sessionStorage.getItem(SCROLL_KEY) || 'null');
    sessionStorage.removeItem(SCROLL_KEY);
    if (saved && saved.path === location.pathname) window.scrollTo(0, saved.y);
  } catch (e) {
    // Ignore unreadable storage.
  }

  // Show or hide fields that only apply to some choices.
  // data-show-when="measure=count,measure=money&source=manual" means
  // (measure is count) OR (measure is money AND source is manual).
  function fieldValue(form, name) {
    var fields = form.querySelectorAll('[name="' + name + '"]');
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      if (f.type === 'radio' || f.type === 'checkbox') {
        if (f.checked) return f.value;
      } else return f.value;
    }
    return '';
  }

  function updateVisibility(form) {
    var targets = form.querySelectorAll('[data-show-when]');
    for (var i = 0; i < targets.length; i++) {
      var rule = targets[i].getAttribute('data-show-when');
      var show = rule.split(',').some(function (alternative) {
        return alternative.split('&').every(function (condition) {
          var parts = condition.split('=');
          return fieldValue(form, parts[0]) === parts[1];
        });
      });
      targets[i].hidden = !show;
    }
  }

  var forms = document.querySelectorAll('form');
  for (var i = 0; i < forms.length; i++) {
    if (!forms[i].querySelector('[data-show-when]')) continue;
    (function (form) {
      updateVisibility(form);
      form.addEventListener('change', function () {
        updateVisibility(form);
      });
    })(forms[i]);
  }

  // Tooltips that follow the pointer over any [data-tip] mark, such as the
  // income donut's slices.
  var tipAreas = document.querySelectorAll('.has-tips');
  for (var t = 0; t < tipAreas.length; t++) setUpTips(tipAreas[t]);

  function setUpTips(area) {
    var box = area.querySelector('.donut-ring') || area;
    var tip = box.querySelector('.chart-tip');
    if (!tip) return;
    function show(event) {
      var mark = event.target.closest && event.target.closest('[data-tip]');
      if (!mark) {
        tip.hidden = true;
        return;
      }
      var rect = box.getBoundingClientRect();
      tip.textContent = mark.getAttribute('data-tip');
      tip.style.left = event.clientX - rect.left + 'px';
      tip.style.top = event.clientY - rect.top + 'px';
      tip.hidden = false;
    }
    box.addEventListener('pointermove', show);
    box.addEventListener('pointerdown', show);
    box.addEventListener('pointerleave', function () {
      tip.hidden = true;
    });
  }

  // Hover and tap tooltips for the net worth charts.
  var charts = document.querySelectorAll('[data-chart]');
  for (var c = 0; c < charts.length; c++) setUpChart(charts[c]);

  function setUpChart(area) {
    var points;
    try {
      points = JSON.parse(area.getAttribute('data-chart'));
    } catch (e) {
      return;
    }
    var svg = area.querySelector('svg');
    var tip = area.querySelector('.chart-tip');
    var line = svg.querySelector('.xhair');
    var dot = svg.querySelector('.hover-dot');
    var height = Number(area.getAttribute('data-height'));
    if (!points.length || !tip || !line || !dot) return;

    function show(clientX) {
      var rect = svg.getBoundingClientRect();
      var x = ((clientX - rect.left) / rect.width) * 1000;
      var best = points[0];
      for (var i = 1; i < points.length; i++) {
        if (Math.abs(points[i].x - x) < Math.abs(best.x - x)) best = points[i];
      }
      line.setAttribute('x1', best.x);
      line.setAttribute('x2', best.x);
      dot.setAttribute('cx', best.x);
      dot.setAttribute('cy', best.y);
      line.removeAttribute('hidden');
      dot.removeAttribute('hidden');
      var value = document.createElement('strong');
      value.textContent = best.value;
      tip.replaceChildren(value, document.createTextNode(best.label));
      tip.style.left = (best.x / 1000) * rect.width + 'px';
      tip.style.top = (best.y / height) * rect.height + 'px';
      tip.hidden = false;
    }

    function hide() {
      line.setAttribute('hidden', '');
      dot.setAttribute('hidden', '');
      tip.hidden = true;
    }

    svg.addEventListener('pointermove', function (e) {
      show(e.clientX);
    });
    svg.addEventListener('pointerdown', function (e) {
      show(e.clientX);
    });
    svg.addEventListener('pointerleave', hide);
  }
})();
