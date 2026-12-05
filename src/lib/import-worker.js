import { importFile } from './import.js';

self.onmessage = async ({ data: file }) => {
  try {
    self.postMessage({ result: await importFile(file, (progress) => self.postMessage({ progress })) });
  } catch (error) {
    self.postMessage({ error: error.message || 'No se pudo leer el archivo.' });
  }
};
