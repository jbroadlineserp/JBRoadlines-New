import { useState, useEffect } from 'react';
import { getFullFileUrl } from '@utils';

export default function DriverAvatar({ photoUrl, name, size = 'lg', borderClass = '' }) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [photoUrl]);

  const initials = name?.[0]?.toUpperCase() || 'D';

  const isLarge = size === 'lg';
  const sizeClasses = isLarge ? 'w-12 h-12 rounded-xl text-lg' : 'w-7 h-7 rounded-lg text-xs';
  
  let textClass = 'text-xs';
  if (size === 'lg') textClass = 'text-lg';
  if (size === 'xl') textClass = 'text-xl';
  
  const widthHeight = size === 'xl' ? 'w-12 h-12 rounded-xl' : sizeClasses;

  const defaultBorder = borderClass || (isLarge ? 'border border-surface-700/50' : 'border border-slate-200');

  if (photoUrl && !hasError) {
    return (
      <img
        src={getFullFileUrl(photoUrl)}
        alt={name}
        onError={() => setHasError(true)}
        className={`${widthHeight} object-cover shrink-0 ${defaultBorder}`}
      />
    );
  }

  return (
    <div className={`${widthHeight} bg-gradient-to-br from-purple-500 to-purple-700 flex items-center justify-center text-white font-bold ${textClass} shrink-0`}>
      {initials}
    </div>
  );
}
