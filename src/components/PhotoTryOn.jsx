import { useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { apiOrigin } from '../utils/apiOrigin';
import { productPhotoUrl } from '../utils/productPreview';

const labels = { slender: 'Slender', balanced: 'Balanced', curvy: 'Curvy', plus: 'Fuller build' };

function PreviewImage({ src, alt, empty }) {
  const [failed, setFailed] = useState(false);
  return <div className="flex h-44 items-center justify-center overflow-hidden rounded-xl bg-[#f0ebe2] sm:h-56">
    {src && !failed
      ? <img src={src} alt={alt} onError={() => setFailed(true)} referrerPolicy="no-referrer" className="h-full w-full object-contain" />
      : <p className="px-3 text-center text-sm text-[#6e6961]">{failed ? 'Image unavailable' : empty}</p>}
  </div>;
}

export default function PhotoTryOn({ active, metrics, items }) {
  const [selection, setSelection] = useState('');
  const [localPhoto, setLocalPhoto] = useState(null);
  const [error, setError] = useState('');
  const item = items.find(entry => entry.slot === selection) ?? items[0];
  // Use the same BMI bands as the backend's reference selector.
  const band = metrics.bmi < 20 ? 'slender' : metrics.bmi < 25 ? 'balanced' : metrics.bmi < 30 ? 'curvy' : 'plus';
  const bodyUrl = `${apiOrigin}/api/tryon/references/${metrics.gender}/${band}/preview`;
  const garmentUrl = localPhoto?.item === item && localPhoto ? localPhoto.url : productPhotoUrl(item?.thumbnailUrl);

  function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError('Choose a JPEG, PNG, or WebP image up to 5 MB.');
      return;
    }
    setError('');
    const reader = new FileReader();
    reader.onload = () => setLocalPhoto({ item, url: reader.result });
    reader.onerror = () => setError('The photo couldn’t be read.');
    reader.readAsDataURL(file);
  }

  return <section aria-labelledby="photo-try-on-heading" className="overflow-auto rounded-xl border border-[#e5ded2] bg-[#fdfcfa] p-4 sm:p-5">
    <h2 id="photo-try-on-heading" className="font-display text-2xl text-[#1a1917]">AI Photo Try-On</h2>
    <p className="mt-1 text-sm text-[#6e6961]">Preview your inputs for photo try-on. Image generation is coming in Day 17.</p>
    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="min-w-0">
        <h3 className="mb-2 text-sm font-semibold">Body reference</h3>
        {active && <PreviewImage key={bodyUrl} src={bodyUrl} alt={`${labels[band]} body reference`} />}
        <p className="mt-2 text-sm text-[#6e6961]">{labels[band]} · {metrics.heightCm} cm · {metrics.weightKg} kg</p>
        <p className="text-xs text-[#6e6961]">Reference silhouette for your build range.</p>
      </div>
      <div className="min-w-0">
        <label className="block text-sm font-semibold">Garment
          <select value={item?.slot ?? ''} onChange={event => { setSelection(event.target.value); setError(''); }}
            className="my-2 min-h-11 w-full rounded-lg border border-[#dfd8cc] bg-white px-2 text-sm">
            {!item && <option value="">No garment selected</option>}
            {items.map(entry => <option key={entry.slot} value={entry.slot}>{entry.title}</option>)}
          </select>
        </label>
        {active && <PreviewImage key={garmentUrl} src={garmentUrl} alt="Garment photo" empty="Choose a product photo to preview." />}
        <label className="file-control mt-2 flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-[#dfd8cc] px-3 text-sm font-semibold">
          <ImagePlus aria-hidden="true" className="h-4 w-4" />
          Upload garment photo
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} className="sr-only" />
        </label>
        {localPhoto && localPhoto.item === item && <button type="button" onClick={() => setLocalPhoto(null)} className="min-h-11 text-sm underline">Remove photo</button>}
        {error && <p role="alert" className="text-sm text-[#a64324]">{error}</p>}
        <p className="mt-2 text-xs text-[#6e6961]">Uploaded photos stay in this browser tab.</p>
      </div>
    </div>
  </section>;
}
