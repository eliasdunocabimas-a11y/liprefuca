import { useRef, useState, type ChangeEvent } from 'react';
import { Camera as CapacitorCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { Camera, ImagePlus, X } from 'lucide-react';

interface PlayerCameraCaptureProps {
  currentPhotoUrl: string | null;
  disabled?: boolean;
  onCaptureFile: (file: File) => Promise<void>;
}

export function PlayerCameraCapture({
  currentPhotoUrl,
  disabled,
  onCaptureFile,
}: PlayerCameraCaptureProps) {
  const [webcamOpen, setWebcamOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  async function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setCameraError(null);
    await onCaptureFile(file);
  }

  function stopWebcam() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setWebcamOpen(false);
  }

  async function handleTakePhotoClick() {
    setCameraError(null);

    if (Capacitor.isNativePlatform()) {
      try {
        const photo = await CapacitorCamera.getPhoto({
          quality: 85,
          allowEditing: false,
          resultType: CameraResultType.DataUrl,
          source: CameraSource.Camera,
        });
        if (photo.dataUrl) {
          const res = await fetch(photo.dataUrl);
          const blob = await res.blob();
          const file = new File([blob], `player_camera.${photo.format || 'jpg'}`, {
            type: blob.type || 'image/jpeg',
          });
          await onCaptureFile(file);
        }
      } catch (err) {
        setCameraError(err instanceof Error ? err.message : 'No se pudo abrir la cámara.');
      }
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
        streamRef.current = stream;
        setWebcamOpen(true);
        setTimeout(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
        }, 50);
      } catch {
        setCameraError(
          'No se pudo iniciar la cámara en el navegador. Puedes usar la opción de subir archivo.'
        );
      }
    } else {
      setCameraError('Cámara directa no disponible en este navegador; usa "Subir foto".');
    }
  }

  async function handleSnapWebcam() {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 480;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.9)
    );
    stopWebcam();
    if (blob) {
      const file = new File([blob], 'player_webcam.jpg', { type: 'image/jpeg' });
      await onCaptureFile(file);
    }
  }

  return (
    <div className="form-stack">
      <div className="row-actions">
        <div className="logo-placeholder" style={{ width: 64, height: 64 }}>
          {currentPhotoUrl ? (
            <img src={currentPhotoUrl} alt="Foto del jugador" />
          ) : (
            <span>FOTO</span>
          )}
        </div>

        <label className="btn-secondary" style={{ cursor: 'pointer' }}>
          <ImagePlus size={15} /> Subir foto
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileInput}
            style={{ display: 'none' }}
            disabled={disabled}
          />
        </label>

        <button
          type="button"
          className="btn-secondary"
          disabled={disabled}
          onClick={handleTakePhotoClick}
        >
          <Camera size={15} /> Tomar con cámara
        </button>
      </div>

      {cameraError && <div className="error-banner">{cameraError}</div>}

      {webcamOpen && (
        <div className="card form-stack">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            style={{ maxWidth: 320, borderRadius: 10, background: '#111' }}
          />
          <div className="row-actions">
            <button type="button" className="btn-primary" onClick={handleSnapWebcam}>
              <Camera size={15} /> Capturar foto
            </button>
            <button type="button" className="btn-secondary" onClick={stopWebcam}>
              <X size={15} /> Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
