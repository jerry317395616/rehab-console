import { createApp } from 'vue';
import CoreEditor from './CoreEditor.vue';

function initialize(event) {
  if (
    event.source !== parent ||
    event.data !== 'rehab-writer-start' ||
    event.ports.length !== 1
  )
    return;
  window.removeEventListener('message', initialize);
  const port = event.ports[0];
  port.onmessage = ({ data }) => {
    if (data?.type !== 'open' || typeof data.html !== 'string') return;
    port.onmessage = null;
    createApp(CoreEditor, { port, rawContent: data.html }).mount('#writer');
  };
  port.postMessage({ type: 'mounted' });
}
window.addEventListener('message', initialize);
