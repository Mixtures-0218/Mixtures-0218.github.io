/**
 * lang.js — 全站双语切换（默认英文 + localStorage 记忆）
 *
 * 用法：
 *  - 页面内所有可翻译元素带 [data-zh] / [data-en] 属性；
 *  - 语言切换按钮：<button class="language-btn" data-lang="zh" onclick="switchLanguage('zh', this)">中文</button>
 *  - 页面加载时调用 initLanguage() 恢复上次选择（默认 en）。
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'site-lang';
  var DEFAULT_LANG = 'en';
  var changeHandlers = [];
  var currentLang = DEFAULT_LANG;

  function getStoredLang() {
    try {
      var stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored === 'zh' || stored === 'en') {
        return stored;
      }
    } catch (e) {
      // localStorage 不可用时静默回退默认语言
    }
    return DEFAULT_LANG;
  }

  var thumbReady = false;
  var resizeBound = false;

  function ensureThumb(toggle) {
    var existing = toggle.querySelector('.language-thumb');
    if (existing !== null) {
      return existing;
    }
    var thumb = document.createElement('span');
    thumb.className = 'language-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    var lens = document.createElement('span');
    lens.className = 'language-thumb-lens';
    thumb.appendChild(lens);
    toggle.insertBefore(thumb, toggle.firstChild);
    toggle.classList.add('has-thumb');
    return thumb;
  }

  function positionThumb(toggle, animate) {
    var activeBtn = toggle.querySelector('.language-btn.active');
    if (activeBtn === null) {
      return;
    }
    var thumb = ensureThumb(toggle);
    var left = activeBtn.offsetLeft;
    var top = activeBtn.offsetTop;
    var width = activeBtn.offsetWidth;
    var height = activeBtn.offsetHeight;
    if (width <= 0 || height <= 0) {
      return;
    }

    var prefersReducedMotion = false;
    if (typeof window.matchMedia === 'function') {
      prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    var shouldAnimate = animate && thumbReady && !prefersReducedMotion;
    if (!shouldAnimate) {
      thumb.classList.remove('is-ready');
      thumb.classList.remove('is-sliding');
      window.clearTimeout(thumb._slideTimer);
    } else if (!thumb.classList.contains('is-ready')) {
      thumb.classList.add('is-ready');
    }

    thumb.style.width = width + 'px';
    thumb.style.height = height + 'px';
    thumb.style.transform = 'translate3d(' + left + 'px, ' + top + 'px, 0)';

    if (shouldAnimate) {
      thumb.classList.remove('is-sliding');
      // Force reflow so rapid toggles replay the liquid stretch cleanly.
      void thumb.offsetWidth;
      thumb.classList.add('is-sliding');
      window.clearTimeout(thumb._slideTimer);
      thumb._slideTimer = window.setTimeout(function () {
        thumb.classList.remove('is-sliding');
      }, 520);
    } else if (!prefersReducedMotion) {
      // Commit the instant position before re-enabling transitions so first paint never slides from 0px.
      void thumb.offsetWidth;
      window.requestAnimationFrame(function () {
        thumb.classList.add('is-ready');
      });
    }
  }

  function computeDragState(leftBtn, rightBtn, startThumbLeft, deltaX) {
    var minLeft = leftBtn.offsetLeft;
    var maxLeft = rightBtn.offsetLeft;
    var span = maxLeft - minLeft;
    var left = startThumbLeft + deltaX;
    if (left < minLeft) {
      left = minLeft;
    }
    if (left > maxLeft) {
      left = maxLeft;
    }
    var progress = 0;
    if (span > 0) {
      progress = (left - minLeft) / span;
    }
    var width = leftBtn.offsetWidth + (rightBtn.offsetWidth - leftBtn.offsetWidth) * progress;
    var height = leftBtn.offsetHeight + (rightBtn.offsetHeight - leftBtn.offsetHeight) * progress;
    var top = leftBtn.offsetTop + (rightBtn.offsetTop - leftBtn.offsetTop) * progress;
    var thumbCenter = left + width * 0.5;
    var leftCenter = leftBtn.offsetLeft + leftBtn.offsetWidth * 0.5;
    var rightCenter = rightBtn.offsetLeft + rightBtn.offsetWidth * 0.5;
    var nearestBtn = leftBtn;
    if (Math.abs(thumbCenter - rightCenter) < Math.abs(thumbCenter - leftCenter)) {
      nearestBtn = rightBtn;
    }
    return {
      left: left,
      top: top,
      width: width,
      height: height,
      nearestBtn: nearestBtn
    };
  }

  function bindToggleDrag(toggle) {
    if (toggle._dragBound) {
      return;
    }
    toggle._dragBound = true;

    var pointerId = null;
    var startClientX = 0;
    var startThumbLeft = 0;
    var isDragging = false;
    var captured = false;
    var suppressClickUntil = 0;
    var leftBtn = null;
    var rightBtn = null;

    function clearDragPreview() {
      var previewBtns = toggle.querySelectorAll('.language-btn');
      for (var i = 0; i < previewBtns.length; i += 1) {
        previewBtns[i].classList.remove('is-drag-target');
      }
      toggle.classList.remove('is-dragging');
    }

    function finishDrag(clientX, isCancel) {
      if (pointerId === null) {
        return;
      }
      var activePointerId = pointerId;
      pointerId = null;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);

      if (captured) {
        captured = false;
        if (typeof toggle.releasePointerCapture === 'function') {
          try {
            toggle.releasePointerCapture(activePointerId);
          } catch (e) {
            // 指针已释放时忽略
          }
        }
      }

      if (!isDragging) {
        return;
      }

      isDragging = false;
      if (!isCancel) {
        suppressClickUntil = Date.now() + 300;
      }
      var thumb = ensureThumb(toggle);
      thumb.classList.remove('is-dragging');
      clearDragPreview();

      var chosenLang = currentLang;
      if (!isCancel && leftBtn !== null && rightBtn !== null) {
        var state = computeDragState(leftBtn, rightBtn, startThumbLeft, clientX - startClientX);
        chosenLang = state.nearestBtn.getAttribute('data-lang');
      }
      leftBtn = null;
      rightBtn = null;

      if (chosenLang !== currentLang) {
        switchLanguage(chosenLang);
      } else {
        positionThumb(toggle, true);
      }
    }

    function onPointerMove(event) {
      if (event.pointerId !== pointerId) {
        return;
      }
      var dx = event.clientX - startClientX;
      var thumb = ensureThumb(toggle);
      if (!isDragging) {
        if (Math.abs(dx) <= 4) {
          return;
        }
        isDragging = true;
        if (typeof toggle.setPointerCapture === 'function') {
          try {
            toggle.setPointerCapture(pointerId);
            captured = true;
          } catch (e) {
            captured = false;
          }
        }
        toggle.classList.add('is-dragging');
        thumb.classList.add('is-dragging');
        thumb.classList.remove('is-sliding');
        window.clearTimeout(thumb._slideTimer);
      }

      if (leftBtn === null || rightBtn === null) {
        return;
      }

      var state = computeDragState(leftBtn, rightBtn, startThumbLeft, dx);
      thumb.style.width = state.width + 'px';
      thumb.style.height = state.height + 'px';
      thumb.style.transform = 'translate3d(' + state.left + 'px, ' + state.top + 'px, 0)';

      if (state.nearestBtn === leftBtn) {
        leftBtn.classList.add('is-drag-target');
        rightBtn.classList.remove('is-drag-target');
      } else {
        rightBtn.classList.add('is-drag-target');
        leftBtn.classList.remove('is-drag-target');
      }
    }

    function onPointerUp(event) {
      if (event.pointerId !== pointerId) {
        return;
      }
      finishDrag(event.clientX, false);
    }

    function onPointerCancel(event) {
      if (event.pointerId !== pointerId) {
        return;
      }
      finishDrag(event.clientX, true);
    }

    toggle.addEventListener('pointerdown', function (event) {
      if (pointerId !== null) {
        return;
      }
      if (event.pointerType === 'mouse' && event.button !== 0) {
        return;
      }
      var buttons = toggle.querySelectorAll('.language-btn');
      if (buttons.length < 2) {
        return;
      }
      if (buttons[0].offsetLeft <= buttons[1].offsetLeft) {
        leftBtn = buttons[0];
        rightBtn = buttons[1];
      } else {
        leftBtn = buttons[1];
        rightBtn = buttons[0];
      }
      var activeBtn = toggle.querySelector('.language-btn.active');
      if (activeBtn === null) {
        return;
      }

      pointerId = event.pointerId;
      startClientX = event.clientX;
      startThumbLeft = activeBtn.offsetLeft;
      isDragging = false;
      captured = false;

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
    });

    // Swallow the single synthetic click fired right after releasing a drag.
    toggle.addEventListener('click', function (event) {
      if (Date.now() < suppressClickUntil) {
        suppressClickUntil = 0;
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
  }

  function syncAllThumbs(animate) {
    var toggles = document.querySelectorAll('.language-toggle');
    for (var i = 0; i < toggles.length; i += 1) {
      positionThumb(toggles[i], animate);
      bindToggleDrag(toggles[i]);
    }
  }

  function bindThumbObservers() {
    if (resizeBound) {
      return;
    }
    resizeBound = true;
    window.addEventListener('resize', function () {
      syncAllThumbs(false);
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        syncAllThumbs(false);
      });
    }
  }

  function applyLanguage(lang, animate) {
    currentLang = lang;

    // 找到当前激活按钮（语言切换按钮 data-lang 属性）
    var buttons = document.querySelectorAll('.language-btn');
    for (var i = 0; i < buttons.length; i += 1) {
      var button = buttons[i];
      if (button.getAttribute('data-lang') === lang) {
        button.classList.add('active');
        button.setAttribute('aria-pressed', 'true');
      } else {
        button.classList.remove('active');
        button.setAttribute('aria-pressed', 'false');
      }
    }

    // 切换所有双语元素文本（只处理带 .text 类的元素，
    // 避免覆盖需要自定义渲染的元素，如详情页描述）
    var elements = document.querySelectorAll('.text[data-zh][data-en]');
    for (var j = 0; j < elements.length; j += 1) {
      var element = elements[j];
      var text;
      if (lang === 'zh') {
        text = element.getAttribute('data-zh');
      } else {
        text = element.getAttribute('data-en');
      }
      element.textContent = text;
    }

    // 同步 <html lang>
    if (document.documentElement) {
      document.documentElement.lang = lang;
    }

    syncAllThumbs(animate);
    if (!thumbReady) {
      window.requestAnimationFrame(function () {
        thumbReady = true;
      });
    }
  }

  function switchLanguage(lang, btn) {
    // 重复点击当前语言时无需重渲染（也避免文章详情视图滚回顶部）
    if (lang === currentLang) {
      return;
    }

    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch (e) {
      // 忽略存储失败
    }
    applyLanguage(lang, true);
    // 通知页面级监听器（如文章详情需要重渲染富文本）
    for (var i = 0; i < changeHandlers.length; i++) {
      changeHandlers[i](lang);
    }
  }

  function registerLanguageChangeHandler(handler) {
    changeHandlers.push(handler);
  }

  function initLanguage() {
    bindThumbObservers();
    applyLanguage(getStoredLang(), false);
  }

  // 暴露全局（页面无模块系统）
  window.switchLanguage = switchLanguage;
  window.initLanguage = initLanguage;
  window.registerLanguageChangeHandler = registerLanguageChangeHandler;
  window.getCurrentLang = function () {
    return currentLang;
  };
})();
