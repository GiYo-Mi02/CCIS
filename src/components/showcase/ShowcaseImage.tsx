import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import { useAuth } from '../../context/AuthContext';

type Props = ImgHTMLAttributes<HTMLImageElement> & { src: string; privatePreview?: boolean };

export default function ShowcaseImage({ src, privatePreview, ...props }: Props) {
  const { session } = useAuth();
  const token = privatePreview ? session?.access_token : undefined;
  const [preview, setPreview] = useState<{ src: string; token: string; url: string } | null>(null);

  useEffect(() => {
    if (!token || !src.startsWith('/showcase-images/posts/')) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    async function load() {
      const response = await fetch(src, {
        headers: { Authorization: 'Bearer ' + token }, signal: controller.signal, redirect: 'error',
      });
      if (!response.ok) return;
      const image = await response.blob();
      if (controller.signal.aborted || !token) return;
      objectUrl = URL.createObjectURL(image);
      setPreview({ src, token, url: objectUrl });
    }
    void load().catch(() => { /* An unavailable preview keeps its alternative text. */ });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, token]);

  const image = privatePreview ? (preview?.src === src && preview.token === token ? preview.url : undefined) : src;
  return <img {...props} src={image} />;
}
