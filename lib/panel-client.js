/**
 * dsh-art-review — client half (visual review panel).
 *
 * Hand-written bundle in the DSH web shell wire format: a CJS factory handed
 * to window.__ModuleLoader__.load({ id, factory }), platform modules resolved
 * through the injected require. Registers a "绘画复盘" button in
 * sidebar.footer.action that opens a full-screen panel: image upload
 * (multi), dimension multi-select, a canvas-rendered annotation overlay on
 * the original image, and automatic save of the annotated PNG into the Eagle
 * "改图" folder via the host /art-review/* routes.
 */
window.__ModuleLoader__.load({
  id: 'dsh-art-review',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    var React = require('react');
    var inject = ['slots'];

    var DIMS = [
      { id: 'structure', label: '结构层：构图·透视·人体·视觉引导' },
      { id: 'light', label: '光色层：色彩·黑白灰·材质' },
      { id: 'lineart', label: '线稿' },
    ];

    var CSS = [
      '.zai-ar-open{flex:none;align-items:center;height:49px;color:var(--dsw-alias-label-primary,#eee);cursor:pointer;background:transparent;border:none;border-radius:12px;gap:8px;padding:0 8px 0 6px;font-family:inherit;font-size:14px;display:inline-flex;overflow:hidden}',
      '.zai-ar-open.wide{flex:1 1 0;min-width:0;width:auto;justify-content:flex-start}',
      '.zai-ar-open.rail{width:36px;height:36px;border-radius:50%;justify-content:center;padding:0;flex:none}',
      '.zai-ar-open-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}',
      '.zai-ar-open:hover{background:var(--dsw-alias-bg-layer-2,#222)}',
      '.zai-ar-panel{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);backdrop-filter:blur(2px)}',
      '.zai-ar-box{width:min(1100px,94vw);max-height:90vh;overflow:auto;display:flex;flex-direction:column;gap:14px;padding:18px 20px;border-radius:14px;background:var(--dsw-alias-bg-layer-1,#181818);color:var(--dsw-alias-label-primary,#eee);border:1px solid var(--dsw-alias-border-subtle,#333);font-size:14px}',
      '.zai-ar-head{display:flex;align-items:center;justify-content:space-between;gap:12px}',
      '.zai-ar-title{font-size:16px;font-weight:600}',
      '.zai-ar-close{cursor:pointer;border:none;background:transparent;color:inherit;font-size:20px;line-height:1}',
      '.zai-ar-drop{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:96px;border:1.5px dashed var(--dsw-alias-border-strong,#555);border-radius:10px;cursor:pointer;padding:14px;text-align:center;color:var(--dsw-alias-label-secondary,#aaa)}',
      '.zai-ar-drop.zai-ar-drag{border-color:var(--dsw-alias-state-accent,#4c9aff);color:var(--dsw-alias-state-accent,#4c9aff)}',
      '.zai-ar-thumbs{display:flex;flex-wrap:wrap;gap:10px}',
      '.zai-ar-thumb{position:relative;width:84px;height:84px;border-radius:8px;overflow:hidden;border:1px solid var(--dsw-alias-border-subtle,#333)}',
      '.zai-ar-thumb img{width:100%;height:100%;object-fit:cover;display:block}',
      '.zai-ar-thumb-x{position:absolute;top:2px;right:2px;width:18px;height:18px;border:none;border-radius:50%;background:rgba(0,0,0,.7);color:#fff;cursor:pointer;font-size:11px;line-height:18px;text-align:center;padding:0}',
      '.zai-ar-dims{display:flex;flex-wrap:wrap;gap:8px}',
      '.zai-ar-dim{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;border:1px solid var(--dsw-alias-border-strong,#555);cursor:pointer;user-select:none}',
      '.zai-ar-dim.zai-ar-on{background:var(--dsw-alias-state-accent,#4c9aff);border-color:var(--dsw-alias-state-accent,#4c9aff);color:#fff}',
      '.zai-ar-dim input{display:none}',
      '.zai-ar-q{width:100%;box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-strong,#555);background:var(--dsw-alias-bg-layer-2,#222);color:inherit;font-size:13px}',
      '.zai-ar-run{padding:10px 22px;border:none;border-radius:10px;background:var(--dsw-alias-state-accent,#4c9aff);color:#fff;font-size:14px;font-weight:600;cursor:pointer}',
      '.zai-ar-run:disabled{opacity:.5;cursor:not-allowed}',
      '.zai-ar-status{font-size:12px;color:var(--dsw-alias-label-secondary,#aaa);min-height:16px;white-space:pre-wrap}',
      '.zai-ar-res{display:flex;flex-direction:column;gap:16px;border-top:1px solid var(--dsw-alias-border-subtle,#333);padding-top:14px}',
      '.zai-ar-resimg{display:flex;flex-direction:column;align-items:flex-start;gap:6px}',
      '.zai-ar-resimg canvas{max-width:100%;max-height:56vh;border-radius:10px;border:1px solid var(--dsw-alias-border-subtle,#333);background:#000}',
      '.zai-ar-resimg img{display:block;width:auto;height:auto;max-width:100%;max-height:60vh;object-fit:contain;border-radius:10px;border:1px solid var(--dsw-alias-border-subtle,#333);background:#000}',
      '.zai-ar-critique{font-size:13px;line-height:1.65;white-space:pre-wrap;color:var(--dsw-alias-label-primary,#eee)}',
      '.zai-ar-saved{font-size:12px;color:#6fce7a}',
      '.zai-ar-err{font-size:12px;color:#ff7a7a;white-space:pre-wrap}',
      '.zai-ar-warn{font-size:12px;color:#f5c96b;white-space:pre-wrap}',
    ].join('\n');

    function apply(ctx) {
      // stylesheet
      ctx.effect(function () {
        var existing = document.querySelector('style[data-zai-ar-css]');
        if (existing) return function () {};
        var tag = document.createElement('style');
        tag.setAttribute('data-zai-ar-css', '1');
        tag.textContent = CSS;
        document.head.appendChild(tag);
        return function () { tag.remove(); };
      }, 'dsh-art-review: panel css');

      ctx.effect(function () {
        var disposeSlot = ctx.slots.inject('sidebar.footer.action', function () {
          return ctx.slots.register({
            name: 'sidebar.footer.action',
            id: 'art-review-panel',
            order: -90,
            label: function () { return '绘画复盘'; }
          }, function (props) {
            return React.createElement(Panel, { wide: props.wide });
          });
        });
        return function () { disposeSlot(); };
      }, 'dsh-art-review: footer action');
    }

    // ---------------- panel ----------------
    function Panel(props) {
      var openState = React.useState(false);
      var open = openState[0];
      var setOpen = openState[1];
      if (!open) return React.createElement('button', {
        type: 'button',
        className: 'zai-ar-open ' + (props.wide ? 'wide' : 'rail'),
        onClick: function () { setOpen(true); },
        title: '打开绘画复盘面板',
        'aria-label': '打开绘画复盘面板'
      }, props.wide ? React.createElement('span', { className: 'zai-ar-open-label' }, '绘画复盘') : '🎨');

      return React.createElement(Modal, {
        onClose: function () { setOpen(false); }
      });
    }

    function Modal(props) {
      var filesState = React.useState([]);
      var files = filesState[0];
      var setFiles = filesState[1];
      var dimsState = React.useState(['composition', 'perspective', 'color']);
      var dims = dimsState[0];
      var setDims = dimsState[1];
      var questionState = React.useState('');
      var question = questionState[0];
      var setQuestion = questionState[1];
      var fidelityState = React.useState(80);
      var fidelity = fidelityState[0];
      var setFidelity = fidelityState[1];
      var busyState = React.useState(false);
      var busy = busyState[0];
      var setBusy = busyState[1];
      var statusState = React.useState('就绪');
      var status = statusState[0];
      var setStatus = statusState[1];
      var resultsState = React.useState([]);
      var results = resultsState[0];
      var setResults = resultsState[1];
      var dragState = React.useState(false);
      var drag = dragState[0];
      var setDrag = dragState[1];
      var warnsState = React.useState([]);
      var warns = warnsState[0];
      var setWarns = warnsState[1];

      React.useEffect(function () {
        var cancelled = false;
        fetch('/art-review/status', { method: 'GET' })
          .then(function (r) { return r.json(); })
          .then(function (data) {
            if (cancelled || !data) return;
            var w = [];
            if (!data.ready) w.push('⚠️ 视觉后端未就绪：检查 DEEPSEEK_API_KEY / ~/.config/dsh-art-review/config.json');
            if (!data.eagle || !data.eagle.configured) {
              w.push('⚠️ Eagle 未配置（需要 config.eagleLibrary / eagleFolderId），批注图将只展示不保存');
            } else {
              w.push('Eagle 目标：' + data.eagle.library + ' → ' + (data.eagle.folderId || '?'));
            }
            setWarns(w);
          })
          .catch(function () {});
        return function () { cancelled = true; };
      }, []);

      function addFiles(list) {
        var accepted = [];
        var pending = list.length;
        if (pending === 0) return;
        Array.prototype.forEach.call(list, function (file) {
          if (!/^image\//.test(file.type)) { pending--; if (pending === 0) finish(); return; }
          var reader = new FileReader();
          reader.onload = function () {
            var dataUrl = String(reader.result);
            var img = new Image();
            img.onload = function () {
              var prepared = prepareImage(img, dataUrl, file.type);
              accepted.push({
                name: file.name,
                dataUrl: prepared.dataUrl,
                base64: prepared.dataUrl.slice(prepared.dataUrl.indexOf(',') + 1),
                mimeType: prepared.mimeType,
                width: prepared.width,
                height: prepared.height,
              });
              pending--;
              if (pending === 0) finish();
            };
            img.onerror = function () { pending--; if (pending === 0) finish(); };
            img.src = dataUrl;
          };
          reader.onerror = function () { pending--; if (pending === 0) finish(); };
          reader.readAsDataURL(file);
        });
        function finish() {
          setFiles(function (prev) {
            var merged = prev.concat(accepted);
            return merged.slice(0, 8);
          });
        }
      }

      function toggleDim(id) {
        setDims(function (prev) {
          return prev.indexOf(id) === -1 ? prev.concat([id]) : prev.filter(function (d) { return d !== id; });
        });
      }

      function run() {
        if (files.length === 0) { setStatus('请先添加图片'); return; }
        if (dims.length === 0) { setStatus('请至少勾选一个分析维度'); return; }
        // 每个 (图片 × 维度) 独立出一张修正示范图，顺序调用
        var combos = [];
        files.forEach(function (f, fi) {
          dims.forEach(function (d) { combos.push({ f: f, fi: fi, dim: d }); });
        });
        var MAX = 16;
        if (combos.length > MAX) {
          setStatus('组合过多（' + combos.length + '），本次只处理前 ' + MAX + ' 个（图 × 维度）');
          combos = combos.slice(0, MAX);
        }
        setBusy(true);
        setResults([]);
        var newResults = [];
        var idx = 0;
        function labelOf(c) {
          var short = { structure: '结构层', light: '光色层', lineart: '线稿' };
          var dimLabel = short[c.dim] || c.dim;
          return (c.f.name || ('图' + (c.fi + 1))) + ' · ' + dimLabel + ' 修正';
        }
        function next() {
          if (idx >= combos.length) {
            setStatus('全部完成：' + newResults.length + ' 张修正示范图' + (newResults.some(function (x) { return x.error; }) ? '（部分失败）' : ''));
            setResults(newResults);
            setBusy(false);
            return;
          }
          var c = combos[idx++];
          setStatus('（' + idx + '/' + combos.length + '）' + labelOf(c) + ' 生成中（先分析指令，再生成改图，约 30~90 秒）…');
          var payload = {
            image: { name: c.f.name, data: c.f.base64, mimeType: c.f.mimeType || 'image/png', width: c.f.width, height: c.f.height },
            dimensions: [c.dim],
            question: question.trim() || '',
            styleFidelity: fidelity,
          };
          fetch('/art-review/edit', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          })
            .then(function (r) { return r.json(); })
            .then(function (data) {
              if (!data || !data.ok) {
                newResults.push({ error: (data && data.error) || '改图失败', label: labelOf(c) });
                next();
                return;
              }
              var mimeType = (data.image && data.image.mimeType) || 'image/png';
              var dataUrl = 'data:' + mimeType + ';base64,' + data.image.b64;
              var item = {
                pngDataUrl: dataUrl,
                critique: (data.instruction || '').trim() ? '『改图指令』' + data.instruction : '',
                label: labelOf(c).replace('修正', '改图'),
                width: (data.image && data.image.width) || 0,
                height: (data.image && data.image.height) || 0,
                saved: false,
              };
              // measure the generated image size (the relay omits it) for Eagle metadata
              var probe = new Image();
              probe.onload = function () {
                item.width = probe.naturalWidth;
                item.height = probe.naturalHeight;
                newResults.push(item);
                return saveOne(item, c.f).then(function () {
                  setResults(newResults.slice());
                  next();
                });
              };
              probe.onerror = function () {
                newResults.push(item);
                return saveOne(item, c.f).then(function () {
                  setResults(newResults.slice());
                  next();
                });
              };
              probe.src = dataUrl;
            })
            .catch(function (err) {
              newResults.push({ error: String((err && err.message) || err), label: labelOf(c) });
              next();
            });
          }
          next();
        }

      function saveOne(item, f) {
        if (item.saved) return Promise.resolve(item);
        if (item.saving) return Promise.resolve(item);
        item.saving = true;
        setStatus('保存到 Eagle 改图…');
        return fetch('/art-review/save-eagle', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            pngDataUrl: item.pngDataUrl,
            baseName: (item.label || (f ? f.name : 'art-review')).replace(/\.[^.]+$/, ''),
            width: item.width,
            height: item.height,
          }),
        })
          .then(function (r) { return r.json(); })
          .then(function (data) {
            item.saving = false;
            if (data && data.ok) {
              item.saved = true;
              item.savedPath = data.path;
              setStatus('已保存到 Eagle：' + data.path);
            } else {
              item.saveError = (data && data.error) || '保存失败';
              setStatus('');
            }
            return item;
          })
          .catch(function (err) {
            item.saving = false;
            item.saveError = String((err && err.message) || err);
            setStatus('');
            return item;
          });
      }

      React.useEffect(function () {
        function onKey(e) { if (e.key === 'Escape') props.onClose(); }
        window.addEventListener('keydown', onKey);
        return function () { window.removeEventListener('keydown', onKey); };
      }, []);

      var fileInput = React.useRef(null);

      return React.createElement('div', {
        className: 'zai-ar-panel',
        onClick: function (e) { if (e.target === e.currentTarget) props.onClose(); }
      }, React.createElement('div', { className: 'zai-ar-box', onClick: function (e) { e.stopPropagation(); } },
        React.createElement('div', { className: 'zai-ar-head' },
          React.createElement('span', { className: 'zai-ar-title' }, '🎨 绘画复盘（可视化批注）'),
          React.createElement('button', { className: 'zai-ar-close', onClick: props.onClose, 'aria-label': '关闭' }, '×')
        ),
        warns.map(function (w, i) { return React.createElement('div', { key: 'w' + i, className: 'zai-ar-warn' }, w); }),

        // upload zone
        React.createElement('div', {
          className: 'zai-ar-drop' + (drag ? ' zai-ar-drag' : ''),
          onClick: function () { if (fileInput.current) fileInput.current.click(); },
          onDragOver: function (e) { e.preventDefault(); setDrag(true); },
          onDragLeave: function () { setDrag(false); },
          onDrop: function (e) {
            e.preventDefault();
            setDrag(false);
            if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files);
          }
        },
          React.createElement('span', null, '点击选择 / 拖入图片（可多选，最多 6 张）'),
          React.createElement('input', {
            ref: fileInput,
            type: 'file',
            accept: 'image/*',
            multiple: true,
            style: { display: 'none' },
            onChange: function (e) {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = '';
            }
          })
        ),

        files.length > 0 && React.createElement('div', { className: 'zai-ar-thumbs' },
          files.map(function (f, i) {
            return React.createElement('div', { key: i, className: 'zai-ar-thumb' },
              React.createElement('img', { src: f.dataUrl, alt: f.name }),
              React.createElement('button', {
                className: 'zai-ar-thumb-x',
                onClick: function () { setFiles(files.filter(function (_, j) { return j !== i; })); }
              }, '×')
            );
          })
        ),

        // dimensions
        React.createElement('div', { className: 'zai-ar-dims' },
          DIMS.map(function (d) {
            var on = dims.indexOf(d.id) !== -1;
            return React.createElement('label', {
              key: d.id,
              className: 'zai-ar-dim' + (on ? ' zai-ar-on' : '')
            },
              React.createElement('input', {
                type: 'checkbox',
                checked: on,
                onChange: function () { toggleDim(d.id); }
              }),
              d.label
            );
          })
        ),

        React.createElement('input', {
          className: 'zai-ar-q',
          placeholder: '补充要求（可选），如：重点看透视和色彩冷暖',
          value: question,
          onChange: function (e) { setQuestion(e.target.value); }
        }),

        // 风格保真度滑动条
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 10, width: '100%' } },
          React.createElement('span', { style: { fontSize: 13, color: 'var(--dsw-alias-label-secondary,#aaa)', whiteSpace: 'nowrap' } }, '风格保真度'),
          React.createElement('input', {
            type: 'range',
            min: 0,
            max: 100,
            step: 5,
            value: fidelity,
            onChange: function (e) { setFidelity(Number(e.target.value)); },
            style: { flex: 1 }
          }),
          React.createElement('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary,#aaa)', whiteSpace: 'nowrap', minWidth: 52, textAlign: 'right' } },
            fidelity >= 80 ? '严格' : fidelity >= 45 ? '适中' : '自由'
          )
        ),
        React.createElement('div', { className: 'zai-ar-status', style: { color: 'var(--dsw-alias-label-secondary,#aaa)' } },
          fidelity >= 80 ? '高保真：严格保持原风格，只做最小修改' : fidelity >= 45 ? '适中：以原风格为主，修改处自然融合' : '自由：允许 AI 以更高完成度重绘风格'
        ),

        React.createElement('button', {
          className: 'zai-ar-run',
          disabled: busy,
          onClick: run
        }, busy ? '生成中…' : '开始分析并生成改图'),

        React.createElement('div', { className: 'zai-ar-status' }, status),

        results.length > 0 && React.createElement('div', { className: 'zai-ar-res' },
          results.map(function (item, i) {
            if (item.error) {
              return React.createElement('div', { key: i, className: 'zai-ar-err' },
                item.label ? React.createElement('strong', null, item.label + '：') : null,
                item.error
              );
            }
            return React.createElement('div', { key: i, className: 'zai-ar-resimg' },
              item.label && React.createElement('div', { style: { fontWeight: 600, fontSize: 14 } }, item.label),
              React.createElement('img', { src: item.pngDataUrl, alt: '改图结果' }),
              React.createElement('div', { className: 'zai-ar-critique' }, item.critique),
              item.saved
                ? React.createElement('div', { className: 'zai-ar-saved' }, '✅ 已保存到 Eagle：' + item.savedPath)
                : React.createElement('div', null,
                    React.createElement('button', {
                      className: 'zai-ar-run',
                      disabled: item.saving,
                      onClick: function () { saveOne(item, files[i % files.length]).then(function () { setResults(function (prev) { return prev.slice(); }); }); }
                    }, item.saving ? '保存中…' : (item.saveError ? '重试保存' : '保存到 Eagle')),
                    item.saveError && React.createElement('div', { className: 'zai-ar-err' }, item.saveError)
                  )
            );
          })
        )
      ));
    }

    // Downscale oversized uploads before sending: the vision API resets
    // connections on very large image payloads ("fetch failed"). Cap the
    // longest side at 1600px, then JPEG-compress if the payload is still big.
    function prepareImage(img, dataUrl, fileType) {
      var W = img.naturalWidth || 0;
      var H = img.naturalHeight || 0;
      var MAX = 1600;
      var mime = dataUrl.slice(5, dataUrl.indexOf(';'));
      var out = { dataUrl: dataUrl, width: W, height: H, mimeType: mime };
      if (W <= 0 || H <= 0) return out;
      if (W <= MAX && H <= MAX && dataUrl.length <= 3.5e6) return out;
      var scale = Math.min(1, MAX / Math.max(W, H));
      var w = Math.max(1, Math.round(W * scale));
      var h = Math.max(1, Math.round(H * scale));
      var c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      var ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      var outUrl = c.toDataURL(fileType === 'image/png' ? 'image/png' : 'image/jpeg', 0.92);
      if (outUrl.length > 3.5e6) {
        outUrl = c.toDataURL('image/jpeg', 0.85);
      }
      mime = outUrl.slice(5, outUrl.indexOf(';'));
      return { dataUrl: outUrl, width: w, height: h, mimeType: mime };
    }

    // ---------------- canvas annotation rendering ----------------
    function renderAnnotated(file, annotations, critique, label) {
      return new Promise(function (resolve) {
        var img = new Image();
        img.onload = function () {
          var W = img.naturalWidth || file.width;
          var H = img.naturalHeight || file.height;
          var canvas = document.createElement('canvas');
          canvas.width = W;
          canvas.height = H;
          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, W, H);
          drawAnnotations(ctx, annotations, W, H);
          var pngDataUrl = canvas.toDataURL('image/png');
          resolve({
            pngDataUrl: pngDataUrl,
            critique: critique,
            label: label || '',
            width: W,
            height: H,
            saved: false,
          });
        };
        img.onerror = function () {
          resolve({ error: '无法读取图片 ' + file.name, label: label || '' });
        };
        img.src = file.dataUrl;
      });
    }

    // Render a color-corrected "effect" image: apply the model's colorRecipe
    // (global brightness/contrast/saturation/hue/temperature + region tints).
    function renderColorEffect(file, recipe, label) {
      return new Promise(function (resolve) {
        var img = new Image();
        img.onload = function () {
          var W = img.naturalWidth || file.width;
          var H = img.naturalHeight || file.height;
          var canvas = document.createElement('canvas');
          canvas.width = W;
          canvas.height = H;
          var ctx = canvas.getContext('2d');
          var filters = [];
          if (recipe.brightness) filters.push('brightness(' + recipe.brightness + ')');
          if (recipe.contrast) filters.push('contrast(' + recipe.contrast + ')');
          if (recipe.saturation) filters.push('saturate(' + recipe.saturation + ')');
          if (recipe.hue) filters.push('hue-rotate(' + recipe.hue + 'deg)');
          if (filters.length) ctx.filter = filters.join(' ');
          ctx.drawImage(img, 0, 0, W, H);
          ctx.filter = 'none';
          // temperature: warm -> orange tint, cool -> blue tint (soft-light)
          if (recipe.temperature) {
            var t = Math.max(-1, Math.min(1, recipe.temperature / 40));
            ctx.globalCompositeOperation = 'soft-light';
            ctx.fillStyle = t >= 0
              ? 'rgba(255,140,50,' + (Math.abs(t) * 0.28).toFixed(3) + ')'
              : 'rgba(60,120,255,' + (Math.abs(t) * 0.28).toFixed(3) + ')';
            ctx.fillRect(0, 0, W, H);
            ctx.globalCompositeOperation = 'source-over';
          }
          // region tints (local color corrections)
          (recipe.regions || []).forEach(function (r) {
            ctx.globalCompositeOperation = r.mode;
            ctx.globalAlpha = r.opacity;
            ctx.fillStyle = r.tint;
            ctx.fillRect(r.x * W, r.y * H, r.w * W, r.h * H);
            ctx.globalAlpha = 1;
            ctx.globalCompositeOperation = 'source-over';
          });
          resolve({
            pngDataUrl: canvas.toDataURL('image/png'),
            critique: '',
            label: label || '色彩效果图',
            width: W,
            height: H,
            saved: false,
          });
        };
        img.onerror = function () {
          resolve({ error: '无法读取图片 ' + file.name, label: label || '色彩效果图' });
        };
        img.src = file.dataUrl;
      });
    }

    function drawAnnotations(ctx, annotations, W, H) {
      var labelFont = Math.max(12, Math.round(W / 60));
      ctx.save();
      annotations.forEach(function (a) {
        try {
          var color = a.color || '#ff4d4f';
          ctx.lineWidth = a.width || 2;
          ctx.strokeStyle = color;
          if (a.dashed) ctx.setLineDash([6 * W / 1000, 4 * W / 1000]);
          else ctx.setLineDash([]);
          var fill = a.fill || null;

          if (a.kind === 'line') {
            ctx.beginPath();
            ctx.moveTo(a.x1 * W, a.y1 * H);
            ctx.lineTo(a.x2 * W, a.y2 * H);
            ctx.stroke();
            if (a.label) drawLabel(ctx, (a.x1 + a.x2) / 2 * W, (a.y1 + a.y2) / 2 * H, a.label, color, W, H);
          } else if (a.kind === 'arrow') {
            var pts = a.points;
            ctx.beginPath();
            ctx.moveTo(pts[0][0] * W, pts[0][1] * H);
            for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * W, pts[i][1] * H);
            ctx.stroke();
            // arrowhead at the last point
            if (pts.length >= 2) {
              var x1 = pts[pts.length - 2][0] * W, y1 = pts[pts.length - 2][1] * H;
              var x2 = pts[pts.length - 1][0] * W, y2 = pts[pts.length - 1][1] * H;
              var ang = Math.atan2(y2 - y1, x2 - x1);
              var head = Math.max(10, (a.width || 2) * 3.5);
              ctx.beginPath();
              ctx.moveTo(x2, y2);
              ctx.lineTo(x2 - head * Math.cos(ang - 0.42), y2 - head * Math.sin(ang - 0.42));
              ctx.lineTo(x2 - head * Math.cos(ang + 0.42), y2 - head * Math.sin(ang + 0.42));
              ctx.closePath();
              ctx.fillStyle = color;
              ctx.fill();
            }
            if (a.label) drawLabel(ctx, pts[0][0] * W, pts[0][1] * H, a.label, color, W, H);
          } else if (a.kind === 'rect') {
            var x = a.x * W, y = a.y * H, w = a.w * W, h = a.h * H;
            if (fill) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); }
            ctx.strokeRect(x, y, w, h);
            if (a.label) drawLabel(ctx, x, Math.max(0, y - 4), a.label, color, W, H);
          } else if (a.kind === 'circle') {
            var cx = a.x * W, cy = a.y * H, r = a.r * W;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            if (fill) { ctx.fillStyle = fill; ctx.fill(); }
            ctx.stroke();
            if (a.label) drawLabel(ctx, cx, Math.max(0, cy - r - 4), a.label, color, W, H);
          } else if (a.kind === 'ellipse') {
            ctx.beginPath();
            ctx.ellipse(a.cx * W, a.cy * H, a.rx * W, a.ry * H, 0, 0, Math.PI * 2);
            if (fill) { ctx.fillStyle = fill; ctx.fill(); }
            ctx.stroke();
            if (a.label) drawLabel(ctx, a.cx * W, Math.max(0, a.cy * H - a.ry * H - 4), a.label, color, W, H);
          } else if (a.kind === 'text') {
            ctx.font = '600 ' + (a.size || 16) * (W / 1000) + 'px system-ui, sans-serif';
            ctx.fillStyle = a.color || '#fff';
            ctx.shadowColor = 'rgba(0,0,0,.85)';
            ctx.shadowBlur = 4;
            ctx.fillText(a.text, a.x * W, a.y * H);
            ctx.shadowBlur = 0;
          } else if (a.kind === 'polygon') {
            var p = a.points;
            ctx.beginPath();
            ctx.moveTo(p[0][0] * W, p[0][1] * H);
            for (var j = 1; j < p.length; j++) ctx.lineTo(p[j][0] * W, p[j][1] * H);
            ctx.closePath();
            if (fill) { ctx.fillStyle = fill; ctx.fill(); }
            ctx.stroke();
            if (a.label) {
              var sx = 0, sy = 0;
              for (var k = 0; k < p.length; k++) { sx += p[k][0]; sy += p[k][1]; }
              drawLabel(ctx, sx / p.length * W, sy / p.length * H, a.label, color, W, H);
            }
          }
        } catch (e) { /* skip a bad annotation */ }
      });
      ctx.restore();
    }

    function drawLabel(ctx, x, y, text, color, W, H) {
      var size = Math.max(11, Math.round(W / 70));
      ctx.font = '600 ' + size + 'px system-ui, sans-serif';
      var w = ctx.measureText(text).width;
      var px = Math.min(Math.max(4, x - w / 2), W - w - 4);
      var py = Math.min(Math.max(size + 2, y - size / 2), H - 4);
      ctx.fillStyle = 'rgba(0,0,0,.6)';
      ctx.fillRect(px - 3, py - size + 2, w + 6, size + 4);
      ctx.fillStyle = color;
      ctx.fillText(text, px, py);
    }

    module.exports = { apply: apply, inject: inject };
    return module.exports;
  }
});
