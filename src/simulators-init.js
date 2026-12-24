(function () {
  'use strict';
  function ready() {
    if (typeof window.initTxSimLab === 'function') window.initTxSimLab(document.getElementById('txSimHost'));
    if (typeof window.initAtomicSwapLab === 'function') window.initAtomicSwapLab(document.getElementById('atomicSwapHost'));
    if (typeof window.initDexSwapLab === 'function') window.initDexSwapLab(document.getElementById('dexSwapHost'));
    if (typeof window.initKeySenseLabTabs === 'function') window.initKeySenseLabTabs('sim', { defaultTab: 'send', hashNames: { send: 'send', atomic: 'atomic-swap', dex: 'dex-swap' } });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
