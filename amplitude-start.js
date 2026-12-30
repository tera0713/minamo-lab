/* amplitude-start.js … Amplitude の計測を始める（録画つき）。このファイルは変えない */
(function () {
  'use strict';
  var key = (window.WAVE_LOOP || {}).AMPLITUDE_API_KEY || '';
  if (new URLSearchParams(location.search).get('check') === '1') return; // 受け入れ条件の確認中は計測しない
  if (!/^[0-9a-f]{32}$/i.test(key)) {
    console.warn('[wave-loop] config.js に Amplitude の API Key が入っていないため、計測は動いていません');
    return;
  }
  window.startAmplitude = function () {
    var a = window.amplitude;
    if (!a || !a.init) {
      console.warn('[wave-loop] Amplitude の部品を読み込めませんでした。広告ブロックを切って、開き直してください');
      return;
    }
    if (window.sessionReplay && window.sessionReplay.plugin) {
      a.add(window.sessionReplay.plugin({ sampleRate: 1 })); // 練習用なので全部録画する
    }
    a.init(key, {
      fetchRemoteConfig: true,
      autocapture: {
        attribution: false,
        pageViews: true,
        sessions: true,
        formInteractions: false,
        fileDownloads: false,
        elementInteractions: true,     // クリック
        frustrationInteractions: true, // 連打（Rage Click）・反応のないクリック（Dead Click）
        networkTracking: false,
        webVitals: false
      }
    });
  };
  document.write('<script src="https://cdn.amplitude.com/script/' + key + '.js"><\/script>');
  document.write('<script>window.startAmplitude();<\/script>');
})();
