import { useEffect, useRef, useState } from 'react';
import type { IScannerControls } from '@zxing/browser';
import { listCameras, scanFromVideo } from '../catalog-assist/barcode';
import { Modal } from './Modal';

export function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 1400;
    g.gain.value = 0.08;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.09);
    o.onended = () => ctx.close();
  } catch {
    /* sin audio */
  }
}

/** Escáner de códigos de barras con la cámara del PC o del móvil */
export function CameraScanner({ onDetected, onClose, continuous = false }: { onDetected(code: string): void; onClose(): void; continuous?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string | undefined>(() => localStorage.getItem('ts.camera') ?? undefined);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const lastRef = useRef<{ code: string; at: number } | null>(null);
  const cbRef = useRef(onDetected);
  cbRef.current = onDetected;

  useEffect(() => {
    let controls: IScannerControls | undefined;
    let cancelled = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Este navegador no permite usar la cámara (se necesita HTTPS).');
      return;
    }
    scanFromVideo(videoRef.current!, deviceId, (code) => {
      const prev = lastRef.current;
      if (prev && prev.code === code && Date.now() - prev.at < 2000) return; // evita lecturas repetidas
      lastRef.current = { code, at: Date.now() };
      beep();
      navigator.vibrate?.(60);
      setLast(code);
      cbRef.current(code);
      if (!continuous) controls?.stop();
    })
      .then((c) => {
        if (cancelled) c.stop();
        else controls = c;
        listCameras().then(setCameras);
      })
      .catch((e: Error) => setError(e.name === 'NotAllowedError' ? 'Permiso de cámara denegado. Actívalo en el navegador.' : `No se pudo abrir la cámara: ${e.message}`));
    return () => {
      cancelled = true;
      controls?.stop();
    };
  }, [deviceId, continuous]);

  return (
    <Modal title="Escanear código de barras" onClose={onClose}>
      {error ? (
        <p className="error">{error}</p>
      ) : (
        <div className="scanner">
          <video ref={videoRef} muted playsInline />
          <div className="scanner-line" />
        </div>
      )}
      <div className="row gap wrap mt">
        {cameras.length > 1 && (
          <select
            value={deviceId ?? ''}
            onChange={(e) => {
              setDeviceId(e.target.value || undefined);
              localStorage.setItem('ts.camera', e.target.value);
            }}
          >
            <option value="">Cámara por defecto</option>
            {cameras.map((c) => (
              <option key={c.deviceId} value={c.deviceId}>{c.label || c.deviceId.slice(0, 8)}</option>
            ))}
          </select>
        )}
        <span className="muted">{last ? `Último: ${last}` : 'Apunta al código de barras…'}</span>
        <button className="btn" onClick={onClose}>{continuous ? 'Terminar' : 'Cancelar'}</button>
      </div>
    </Modal>
  );
}
