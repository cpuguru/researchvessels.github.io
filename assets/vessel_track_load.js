/* Vessel track load and retry. The vessel page keeps the map drawing code. */
(function () {
  function create(opts) {
    const id = opts.id;
    const trackFile = opts.trackFile;
    const trackSrc = opts.trackSrc;
    const loadScript = opts.loadScript;
    const TK = opts.TK;
    const h = opts.h;
    let trackAttempt = 0;
    let trackRetry = null;
    let drawnTracks = null;

    async function loadTrackCollection(bust) {
      const src = trackFile ? (bust ? trackFile + (trackFile.indexOf('?') < 0 ? '?' : '&') + 'retry=' + (++trackAttempt) : trackFile) : null;
      const base = src ? await loadScript(src, () => RV.tracksFor(id)) : null;
      /* A missing file is an empty result. A listed file that does not load stays a failure even when supplemental tracks arrive. */
      const scriptFailed = !!trackFile && !base;
      const feats = base && base.features ? base.features.map(f => ({type: 'Feature', geometry: f.geometry, properties: Object.assign({}, f.properties, {src: trackSrc === 'ncei' ? 'ncei' : 'r2r'})})) : [];
      if (window.RV_JASADCP && RV_JASADCP.hasShip(id)) {
        const extra = await RV_JASADCP.featuresForShip(id);
        extra.forEach(f => feats.push(f));
      }
      if (scriptFailed && !feats.length) return null;
      const fc = {type: 'FeatureCollection', features: feats};
      if (scriptFailed) fc.primaryFailed = true;
      return fc;
    }

    function remember(fc) {
      drawnTracks = fc;
    }

    function drawn() {
      return drawnTracks;
    }

    function replaceDrawnTracks(map, fc) {
      drawnTracks = fc;
      TK.ids = new Set();
      TK.byId = new Map();
      fc.features.forEach(f => {
        TK.ids.add(f.properties.cruise_id);
        TK.byId.set(f.properties.cruise_id, f);
      });
      const src = map.getSource && map.getSource('tracks');
      if (src && src.setData) src.setData({type: 'FeatureCollection', features: fc.features});
      const yMap = document.getElementById('mapyr');
      if (yMap) fc.features.forEach(f => {
        const y = f.properties && f.properties.year;
        if (Number.isInteger(y) && y > 1900 && ![...yMap.options].some(o => o.value === String(y))) yMap.append(h('option', {value: String(y)}, String(y)));
      });
      TK.tracksReady = true;
      if (typeof TK.apply === 'function') TK.apply();
    }

    function applyLoadedTracks(map, fc, tools, addTracks) {
      try {
        TK.tracksFailed = !!(fc && fc.primaryFailed);
        if (fc && fc.features && fc.features.length) {
          if (map.getSource && map.getSource('tracks')) replaceDrawnTracks(map, fc);
          else addTracks(map, fc, tools);
        } else if (!fc) {
          TK.tracksFailed = true;
          TK.tracksReady = false;
        }
      } catch (err) {
        console.error('tracks', err);
        TK.tracksFailed = true;
        TK.tracksReady = false;
      }
      if (TK.tracksFailed) {
        if (typeof TK.onTracks === 'function') TK.onTracks();
        return;
      }
      if (!TK.tracksReady) {
        TK.tracksReady = true;
        if (typeof TK.onTracks === 'function') TK.onTracks();
      } else if (typeof TK.onTracks === 'function') TK.onTracks();
    }

    function bindRetry(map, tools, addTracks) {
      TK.retryTracks = () => {
        if (trackRetry) return trackRetry;
        if (!TK.tracksFailed) return Promise.resolve(true);
        trackRetry = loadTrackCollection(true).then(fc => {
          applyLoadedTracks(map, fc, tools, addTracks);
          return !TK.tracksFailed;
        }).catch(err => {
          console.error('tracks', err);
          TK.tracksFailed = true;
          if (typeof TK.onTracks === 'function') TK.onTracks();
          return false;
        }).then(ok => {
          trackRetry = null;
          return ok;
        }, err => {
          trackRetry = null;
          throw err;
        });
        return trackRetry;
      };
    }

    function settle(map, tools, tracksReady, addTracks) {
      return tracksReady.then(fc => applyLoadedTracks(map, fc, tools, addTracks)).catch(err => {
        console.error('tracks', err);
        TK.tracksFailed = true;
        TK.tracksReady = false;
        if (typeof TK.onTracks === 'function') TK.onTracks();
      });
    }

    return {
      loadTrackCollection: loadTrackCollection,
      remember: remember,
      drawn: drawn,
      bindRetry: bindRetry,
      settle: settle
    };
  }

  window.RV_VESSEL_TRACK_LOAD = {create: create};
})();
