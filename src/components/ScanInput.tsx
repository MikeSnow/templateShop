import { useEffect, useRef, useState } from 'react';
import { CameraScanner } from './CameraScanner';

/**
 * Campo para lector de código de barras.
 * - Pistola USB/Bluetooth: actúa como teclado y termina con Intro → se envía solo.
 * - Botón de cámara: lee el código con la cámara del PC/móvil.
 */
export function ScanInput({ onScan, placeholder = 'Escanea o escribe el código…', autoFocus = true, continuousCamera = false, keepFocus = false }: { onScan(code: string): void; placeholder?: string; autoFocus?: boolean; continuousCamera?: boolean; keepFocus?: boolean }) {
  const [value, setValue] = useState('');
  const [camera, setCamera] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!keepFocus) return;
    // En modo mostrador devolvemos el foco al campo para que la pistola siempre escriba aquí
    const id = setInterval(() => {
      const active = document.activeElement;
      if (!camera && (!active || active === document.body)) ref.current?.focus();
    }, 800);
    return () => clearInterval(id);
  }, [keepFocus, camera]);

  const submit = () => {
    const code = value.trim();
    if (!code) return;
    setValue('');
    onScan(code);
  };

  return (
    <div className="scan-input">
      <span className="scan-icon" aria-hidden>▥</span>
      <input
        ref={ref}
        value={value}
        autoFocus={autoFocus}
        inputMode="text"
        autoComplete="off"
        placeholder={placeholder}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            submit();
          }
        }}
        aria-label="Código de barras"
      />
      <button type="button" className="btn" onClick={submit}>OK</button>
      <button type="button" className="btn btn-accent" onClick={() => setCamera(true)} title="Usar cámara">📷 Cámara</button>
      {camera && (
        <CameraScanner
          continuous={continuousCamera}
          onDetected={(c) => {
            onScan(c);
            if (!continuousCamera) setCamera(false);
          }}
          onClose={() => {
            setCamera(false);
            ref.current?.focus();
          }}
        />
      )}
    </div>
  );
}
