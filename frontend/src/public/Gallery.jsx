import { useId } from 'react';
import { AssetImage } from './PublicUI.jsx';

export function Gallery({ images, title, subject, className }) {
  const headingId = useId();
  if (!images?.length) return null;

  return (
    <section className={'photo-gallery ' + className} aria-labelledby={headingId}>
      <div className="section-heading"><h2 id={headingId}>{title}</h2></div>
      <ul className="photo-gallery-grid" role="list">
        {images.map((item, index) => (
          <li className="photo-gallery-frame" key={item.id ?? index}>
            <AssetImage
              src={item.url ?? item}
              alt={'Foto ' + (index + 1) + ' de ' + subject}
              loading="lazy"
              decoding="async"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
