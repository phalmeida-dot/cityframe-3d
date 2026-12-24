import { Capacitor } from '@capacitor/core';

export type SaveOutcome = 'downloaded' | 'shared' | 'cancelled';

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + step)));
  return btoa(bin);
}

function blobDownload(bytes: Uint8Array, name: string, mime: string) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/**
 * Salva um arquivo exportado (.stl, .3mf, .obj).
 * - Web/PWA: download normal pelo navegador (como antes).
 * - App Android (Capacitor): grava no cache do app e abre o menu nativo de compartilhar/salvar
 *   (fatiador, WhatsApp, Drive, Downloads...), porque <a download> com blob falha no WebView.
 */
export async function saveExport(bytes: Uint8Array, name: string, mime: string): Promise<SaveOutcome> {
  if (Capacitor.isNativePlatform()) {
    try {
      const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
      const { uri } = await Filesystem.writeFile({ path: 'cityframe/' + name, data: toBase64(bytes), directory: Directory.Cache, recursive: true });
      try {
        await Share.share({ title: name, files: [uri], dialogTitle: name });
        return 'shared';
      } catch (e) {
        if (/cancel/i.test(String((e as Error)?.message ?? e))) return 'cancelled';
        throw e;
      }
    } catch (e) {
      console.warn('Compartilhamento nativo indisponível, usando download:', e);
      const file = new File([bytes as BlobPart], name, { type: mime });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: name }); return 'shared'; } catch { /* segue para o download */ }
      }
    }
  }
  blobDownload(bytes, name, mime);
  return 'downloaded';
}
