import { useEffect, useRef, useState } from 'react';
import { bitmapToDataUrl, fileToCompressedDataUrl } from '../core/image';
import { toast } from '../state/toast';
import { Modal } from './Modal';

/** Captura de foto: cámara en vivo (PC/móvil) o archivo/galería. Devuelve data URL JPEG comprimido. */
export function PhotoCapture({ onPhoto, label = 'Añadir foto' }: { onPhoto(dataUrl: string): void; label?: string }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [live, setLive] = useState(false);

  return (
    <>
      <div className="row gap wrap">
        <button type="button" className="btn btn-accent" onClick={() => setLive(true)}>📸 {label}</button>
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>🖼 Subir / galería</button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          multiple
          onChange={async (e) => {
            for (const f of Array.from(e.target.files ?? [])) {
              try {
                onPhoto(await fileToCompressedDataUrl(f));
              } catch (err) {
                toast.error(err);
              }
            }
            e.target.value = '';
          }}
        />
      </div>
      {live && <LiveCamera onClose={() => setLive(false)} onPhoto={(p) => { onPhoto(p); setLive(false); }} />}
    </>
  );
}

function LiveCamera({ onPhoto, onClose }: { onPhoto(d: string): void; onClose(): void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');

  useEffect(() => {
    let stream: MediaStream | undefined;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
      } catch (e) {
        setError((e as Error).name === 'NotAllowedError' ? 'Permiso de cámara denegado.' : 'No se pudo abrir la cámara.');
      }
    })();
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [facing]);

  return (
    <Modal title="Hacer foto" onClose={onClose}>
      {error ? <p className="error">{error}</p> : <video ref={videoRef} className="live-video" muted playsInline />}
      <div className="row gap mt">
        <button className="btn btn-accent" disabled={!!error} onClick={() => videoRef.current && onPhoto(bitmapToDataUrl(videoRef.current, 1280))}>● Capturar</button>
        <button className="btn" onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}>🔄 Cambiar cámara</button>
        <button className="btn" onClick={onClose}>Cancelar</button>
      </div>
    </Modal>
  );
}
