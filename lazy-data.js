(() => {
  'use strict';
  const sources = {
    supplierOptions: {src:'supplier-options-data.js?v=20261215-lazy1', global:'PK_SUPPLIER_OPTIONS', fallback:() => ({})},
    latestSuppliers: {src:'latest-suppliers.js?v=20261215-lazy1', global:'PK_LATEST_SUPPLIERS', fallback:() => ({})},
    reorderPoints: {src:'reorder-points-data.js?v=20261215-lazy1', global:'PK_ROP_DATA', fallback:() => []}
  };
  const states = new Map();
  for (const source of Object.values(sources)) window[source.global] ??= source.fallback();

  function load(name) {
    const source = sources[name];
    if (!source) return Promise.reject(new Error(`Unknown WMS data set: ${name}`));
    if (states.get(name)?.status === 'loaded') return Promise.resolve(window[source.global]);
    if (states.get(name)?.promise) return states.get(name).promise;
    const script = document.createElement('script');
    script.src = source.src;
    script.async = true;
    script.dataset.lazyData = name;
    const state = {status:'loading',script,promise:null};
    state.promise = new Promise((resolve,reject) => {
      script.onload = () => {
        state.status = 'loaded';
        window.dispatchEvent(new CustomEvent('pkwms-data-loaded',{detail:{name}}));
        resolve(window[source.global]);
      };
      script.onerror = () => {
        script.remove();
        state.status = 'error';
        state.promise = null;
        reject(new Error(`โหลดข้อมูล ${name} ไม่สำเร็จ`));
      };
      document.head.append(script);
    });
    states.set(name,state);
    return state.promise;
  }

  const tabs = {
    incoming:'supplierOptions',
    'product-history':'latestSuppliers',
    reorder:'reorderPoints'
  };
  window.PKWmsLazyData = {
    load,
    loadForTab(tab) { return tabs[tab] ? load(tabs[tab]) : Promise.resolve(null); },
    isLoaded(name) { return states.get(name)?.status === 'loaded'; },
    status(name) { return states.get(name)?.status || 'idle'; }
  };
})();
