(function () {
  'use strict';
  function ready() {
    if (typeof window.initTxSimLab === 'function') window.initTxSimLab(document.getElementById('txSimHost'));
    if (typeof window.initAtomicSwapLab === 'function') window.initAtomicSwapLab(document.getElementById('atomicSwapHost'));
    if (typeof window.initDexSwapLab === 'function') window.initDexSwapLab(document.getElementById('dexSwapHost'));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
