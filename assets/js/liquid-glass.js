/* Liquid Glass progressive enhancement for Home.html.
 * 1. All desktop hover pointers: delegated specular sheen & rim-angle shift
 *    (covers both static elements and dynamically created .city-card).
 * 2. Chromium only: rounded-rect bevel SDF <feDisplacementMap> refraction
 *    with subtle chromatic aberration (Safari/Firefox keep pure CSS optics).
 */
(function () {
    'use strict';

    var motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    var transparencyQuery = window.matchMedia('(prefers-reduced-transparency: reduce)');
    var hoverQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

    function isChromiumEngine() {
        if (navigator.userAgentData && Array.isArray(navigator.userAgentData.brands)) {
            for (var i = 0; i < navigator.userAgentData.brands.length; i += 1) {
                var brand = navigator.userAgentData.brands[i].brand;
                if (brand === 'Chromium' || brand === 'Google Chrome' || brand === 'Microsoft Edge') {
                    return true;
                }
            }
        }
        var ua = navigator.userAgent || '';
        return /Chrome\/|Chromium\/|Edg\//.test(ua);
    }

    function clearSpecular(element) {
        if (element === null) {
            return;
        }
        element.style.removeProperty('--glass-mx');
        element.style.removeProperty('--glass-my');
        element.style.removeProperty('--glass-angle');
    }

    function initPointerSpecular() {
        if (!hoverQuery.matches) {
            return;
        }
        var activeEl = null;
        var rafId = null;
        var nextX = 20;
        var nextY = 4;
        var nextAngle = 315;

        function applyFrame() {
            rafId = null;
            if (activeEl === null) {
                return;
            }
            activeEl.style.setProperty('--glass-mx', nextX.toFixed(1) + '%');
            activeEl.style.setProperty('--glass-my', nextY.toFixed(1) + '%');
            activeEl.style.setProperty('--glass-angle', nextAngle.toFixed(1) + 'deg');
        }

        document.addEventListener('pointermove', function (event) {
            if (motionQuery.matches || transparencyQuery.matches) {
                if (rafId !== null) {
                    window.cancelAnimationFrame(rafId);
                    rafId = null;
                }
                if (activeEl !== null) {
                    clearSpecular(activeEl);
                    activeEl = null;
                }
                return;
            }

            var target = null;
            if (event.target && typeof event.target.closest === 'function') {
                target = event.target.closest('.glass');
            }
            if (target !== activeEl) {
                // Flush the last pointer position onto the element being left so the rim light stays there.
                if (rafId !== null) {
                    window.cancelAnimationFrame(rafId);
                    applyFrame();
                }
                activeEl = target;
            }
            if (activeEl === null) {
                return;
            }

            var rect = activeEl.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) {
                return;
            }
            var localX = event.clientX - rect.left;
            var localY = event.clientY - rect.top;
            nextX = (localX / rect.width) * 100;
            nextY = (localY / rect.height) * 100;

            var dx = localX - rect.width * 0.5;
            var dy = localY - rect.height * 0.5;
            var deg = Math.atan2(dy, dx) * (180 / Math.PI) + 90;
            if (deg < 0) {
                deg += 360;
            }
            nextAngle = deg;

            if (rafId === null) {
                rafId = window.requestAnimationFrame(applyFrame);
            }
        });

        function resetAllSpecular() {
            if (rafId !== null) {
                window.cancelAnimationFrame(rafId);
                rafId = null;
            }
            activeEl = null;
            var allGlass = document.querySelectorAll('.glass');
            for (var i = 0; i < allGlass.length; i += 1) {
                clearSpecular(allGlass[i]);
            }
        }

        function handlePreferenceChange() {
            if (motionQuery.matches || transparencyQuery.matches) {
                resetAllSpecular();
            }
        }

        if (typeof motionQuery.addEventListener === 'function') {
            motionQuery.addEventListener('change', handlePreferenceChange);
        }
        if (typeof transparencyQuery.addEventListener === 'function') {
            transparencyQuery.addEventListener('change', handlePreferenceChange);
        }

        document.documentElement.addEventListener('pointerleave', function () {
            if (rafId !== null) {
                window.cancelAnimationFrame(rafId);
                applyFrame();
            }
            activeEl = null;
        });
    }

    function roundedRectDistance(px, py, halfW, halfH, radius) {
        var qx = Math.abs(px) - (halfW - radius);
        var qy = Math.abs(py) - (halfH - radius);
        var outX = Math.max(qx, 0);
        var outY = Math.max(qy, 0);
        var outside = Math.hypot(outX, outY);
        var inside = Math.min(Math.max(qx, qy), 0);
        return outside + inside - radius;
    }

    function buildDisplacementDataUrl(width, height, radius, bevelWidth) {
        var maxSide = 420;
        var scaleRatio = 1;
        if (width > maxSide || height > maxSide) {
            scaleRatio = maxSide / Math.max(width, height);
        }
        var mapW = Math.max(32, Math.round(width * scaleRatio));
        var mapH = Math.max(32, Math.round(height * scaleRatio));
        var scaledRadius = Math.min(radius * scaleRatio, Math.min(mapW, mapH) * 0.5);
        var scaledBevel = Math.max(4, Math.min(bevelWidth * scaleRatio, Math.min(mapW, mapH) * 0.42));

        var canvas = document.createElement('canvas');
        canvas.width = mapW;
        canvas.height = mapH;
        var ctx = canvas.getContext('2d');
        var image = ctx.createImageData(mapW, mapH);
        var data = image.data;

        var halfW = mapW * 0.5;
        var halfH = mapH * 0.5;
        var eps = 1;

        for (var y = 0; y < mapH; y += 1) {
            var py = y + 0.5 - halfH;
            for (var x = 0; x < mapW; x += 1) {
                var px = x + 0.5 - halfW;
                var dist = roundedRectDistance(px, py, halfW, halfH, scaledRadius);
                var offset = (y * mapW + x) * 4;
                var red = 128;
                var green = 128;

                if (dist <= 0 && dist > -scaledBevel) {
                    var t = 1 + dist / scaledBevel;
                    // Smooth convex lens slope: flat inside, stronger bending near the rim.
                    var strength = Math.pow(t, 1.5) * (1 - 0.10 * Math.pow(t, 4));

                    var gx = roundedRectDistance(px + eps, py, halfW, halfH, scaledRadius)
                        - roundedRectDistance(px - eps, py, halfW, halfH, scaledRadius);
                    var gy = roundedRectDistance(px, py + eps, halfW, halfH, scaledRadius)
                        - roundedRectDistance(px, py - eps, halfW, halfH, scaledRadius);
                    var len = Math.hypot(gx, gy);
                    if (len > 0.0001) {
                        var nx = gx / len;
                        var ny = gy / len;
                        // Max deviation is 116, keeping values strictly inside [12, 244].
                        red = Math.round(128 - nx * strength * 116);
                        green = Math.round(128 - ny * strength * 116);
                    }
                }

                data[offset] = red;
                data[offset + 1] = green;
                data[offset + 2] = 128;
                data[offset + 3] = 255;
            }
        }

        ctx.putImageData(image, 0, 0);
        return canvas.toDataURL('image/png');
    }

    function createFilterElement(filterId, width, height, radius, bevelWidth, scaleAmount) {
        var svgNS = 'http://www.w3.org/2000/svg';
        var filter = document.createElementNS(svgNS, 'filter');
        filter.setAttribute('id', filterId);
        filter.setAttribute('filterUnits', 'userSpaceOnUse');
        filter.setAttribute('primitiveUnits', 'userSpaceOnUse');
        filter.setAttribute('x', '0');
        filter.setAttribute('y', '0');
        filter.setAttribute('width', String(width));
        filter.setAttribute('height', String(height));
        filter.setAttribute('color-interpolation-filters', 'sRGB');

        var mapUrl = buildDisplacementDataUrl(width, height, radius, bevelWidth);
        var feImage = document.createElementNS(svgNS, 'feImage');
        feImage.setAttribute('href', mapUrl);
        feImage.setAttribute('x', '0');
        feImage.setAttribute('y', '0');
        feImage.setAttribute('width', String(width));
        feImage.setAttribute('height', String(height));
        feImage.setAttribute('preserveAspectRatio', 'none');
        feImage.setAttribute('result', 'displacementMap');
        filter.appendChild(feImage);

        var rDisp = document.createElementNS(svgNS, 'feDisplacementMap');
        rDisp.setAttribute('in', 'SourceGraphic');
        rDisp.setAttribute('in2', 'displacementMap');
        rDisp.setAttribute('scale', String(scaleAmount));
        rDisp.setAttribute('xChannelSelector', 'R');
        rDisp.setAttribute('yChannelSelector', 'G');
        rDisp.setAttribute('result', 'dispR');
        filter.appendChild(rDisp);

        var gDisp = document.createElementNS(svgNS, 'feDisplacementMap');
        gDisp.setAttribute('in', 'SourceGraphic');
        gDisp.setAttribute('in2', 'displacementMap');
        gDisp.setAttribute('scale', String((scaleAmount * 0.88).toFixed(1)));
        gDisp.setAttribute('xChannelSelector', 'R');
        gDisp.setAttribute('yChannelSelector', 'G');
        gDisp.setAttribute('result', 'dispG');
        filter.appendChild(gDisp);

        var bDisp = document.createElementNS(svgNS, 'feDisplacementMap');
        bDisp.setAttribute('in', 'SourceGraphic');
        bDisp.setAttribute('in2', 'displacementMap');
        bDisp.setAttribute('scale', String((scaleAmount * 0.76).toFixed(1)));
        bDisp.setAttribute('xChannelSelector', 'R');
        bDisp.setAttribute('yChannelSelector', 'G');
        bDisp.setAttribute('result', 'dispB');
        filter.appendChild(bDisp);

        var rMat = document.createElementNS(svgNS, 'feColorMatrix');
        rMat.setAttribute('in', 'dispR');
        rMat.setAttribute('type', 'matrix');
        rMat.setAttribute('values', '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0');
        rMat.setAttribute('result', 'chanR');
        filter.appendChild(rMat);

        var gMat = document.createElementNS(svgNS, 'feColorMatrix');
        gMat.setAttribute('in', 'dispG');
        gMat.setAttribute('type', 'matrix');
        gMat.setAttribute('values', '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0');
        gMat.setAttribute('result', 'chanG');
        filter.appendChild(gMat);

        var bMat = document.createElementNS(svgNS, 'feColorMatrix');
        bMat.setAttribute('in', 'dispB');
        bMat.setAttribute('type', 'matrix');
        bMat.setAttribute('values', '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0');
        bMat.setAttribute('result', 'chanB');
        filter.appendChild(bMat);

        var blendRG = document.createElementNS(svgNS, 'feBlend');
        blendRG.setAttribute('in', 'chanR');
        blendRG.setAttribute('in2', 'chanG');
        blendRG.setAttribute('mode', 'screen');
        blendRG.setAttribute('result', 'rg');
        filter.appendChild(blendRG);

        var blendRGB = document.createElementNS(svgNS, 'feBlend');
        blendRGB.setAttribute('in', 'rg');
        blendRGB.setAttribute('in2', 'chanB');
        blendRGB.setAttribute('mode', 'screen');
        blendRGB.setAttribute('result', 'refracted');
        filter.appendChild(blendRGB);

        return filter;
    }

    function initChromiumRefraction(targets) {
        if (!isChromiumEngine() || typeof window.ResizeObserver !== 'function') {
            return;
        }

        var svgNS = 'http://www.w3.org/2000/svg';
        var svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('width', '0');
        svg.setAttribute('height', '0');
        svg.style.position = 'fixed';
        svg.style.width = '0';
        svg.style.height = '0';
        svg.style.overflow = 'hidden';
        svg.style.pointerEvents = 'none';
        var defs = document.createElementNS(svgNS, 'defs');
        svg.appendChild(defs);
        document.body.appendChild(svg);

        var states = [];
        for (var i = 0; i < targets.length; i += 1) {
            states.push({
                el: targets[i],
                id: 'liquid-lens-' + i,
                lastW: 0,
                lastH: 0,
                filterNode: null
            });
        }

        function clearInlineBackdrop() {
            for (var i = 0; i < states.length; i += 1) {
                states[i].el.style.removeProperty('backdrop-filter');
                states[i].el.style.removeProperty('-webkit-backdrop-filter');
                states[i].lastW = 0;
                states[i].lastH = 0;
            }
        }

        function updateState(state) {
            if (transparencyQuery.matches) {
                return;
            }
            var rect = state.el.getBoundingClientRect();
            var w = Math.round(rect.width);
            var h = Math.round(rect.height);
            if (w < 24 || h < 24) {
                return;
            }
            if (Math.abs(w - state.lastW) < 2 && Math.abs(h - state.lastH) < 2) {
                return;
            }
            state.lastW = w;
            state.lastH = h;

            var style = window.getComputedStyle(state.el);
            var rawRadius = parseFloat(style.borderTopLeftRadius);
            if (Number.isNaN(rawRadius)) {
                rawRadius = 24;
            }
            var clampedRadius = Math.min(rawRadius, Math.min(w, h) * 0.5);
            var isPill = h <= 64;
            var bevel = 28;
            var scale = 38;
            if (isPill) {
                bevel = Math.max(12, Math.round(h * 0.44));
                scale = Math.min(26, Math.round(bevel * 1.15));
            } else if (state.el.classList.contains('introduction')) {
                bevel = 30;
                scale = 52;
            }

            var nextFilter = createFilterElement(state.id, w, h, clampedRadius, bevel, scale);
            if (state.filterNode !== null) {
                defs.replaceChild(nextFilter, state.filterNode);
            } else {
                defs.appendChild(nextFilter);
            }
            state.filterNode = nextFilter;

            var blurSpec = 'blur(var(--glass-blur)) saturate(var(--glass-saturate)) brightness(var(--glass-brightness))';
            if (isPill) {
                blurSpec = 'blur(var(--glass-clear-blur)) saturate(var(--glass-clear-saturate)) brightness(var(--glass-clear-brightness))';
            } else if (state.el.classList.contains('introduction')) {
                blurSpec = 'blur(4px) saturate(210%) brightness(1.06)';
            } else if (state.el.classList.contains('card')) {
                blurSpec = 'blur(11px) saturate(195%) brightness(1.06)';
            }
            // Blur first, then refract so edge lensing stays crisp.
            state.el.style.backdropFilter = blurSpec + ' url(#' + state.id + ')';
            state.el.style.webkitBackdropFilter = blurSpec + ' url(#' + state.id + ')';
        }

        var pendingTargets = [];
        var debounceTimer = null;

        function flushResizes() {
            debounceTimer = null;
            for (var i = 0; i < pendingTargets.length; i += 1) {
                var target = pendingTargets[i];
                for (var k = 0; k < states.length; k += 1) {
                    if (states[k].el === target) {
                        updateState(states[k]);
                        break;
                    }
                }
            }
            pendingTargets = [];
        }

        var observer = new ResizeObserver(function (entries) {
            for (var j = 0; j < entries.length; j += 1) {
                var target = entries[j].target;
                if (pendingTargets.indexOf(target) === -1) {
                    pendingTargets.push(target);
                }
            }
            if (debounceTimer !== null) {
                window.clearTimeout(debounceTimer);
            }
            debounceTimer = window.setTimeout(flushResizes, 120);
        });

        for (var m = 0; m < states.length; m += 1) {
            updateState(states[m]);
            observer.observe(states[m].el);
        }

        if (typeof transparencyQuery.addEventListener === 'function') {
            transparencyQuery.addEventListener('change', function () {
                if (transparencyQuery.matches) {
                    clearInlineBackdrop();
                } else {
                    for (var i = 0; i < states.length; i += 1) {
                        updateState(states[i]);
                    }
                }
            });
        }
    }

    function init() {
        initPointerSpecular();
        var refractionTargets = document.querySelectorAll('.language-toggle, .social-links, .introduction, .card');
        initChromiumRefraction(refractionTargets);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
