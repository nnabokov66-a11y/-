'use strict';
importScripts('scheduler.js');
self.onmessage = function (event) {
  try { self.postMessage({ok: true, result: ScheduleCore.generate(event.data, {timeoutMs: 6500})}); }
  catch (error) { self.postMessage({ok: false, error: error.message}); }
};
