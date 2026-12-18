import React from 'react';

export const GraphiteBrandMark: React.FC<{ readonly size?: number }> = ({ size = 24 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 256 256"
    fill="none"
    aria-hidden="true"
    className="shrink-0"
  >
    <rect
      x="12"
      y="12"
      width="232"
      height="232"
      rx="52"
      fill="#262930"
      stroke="#3f4652"
      strokeWidth="8"
    />
    <polygon
      points="128,44 200,86 200,170 128,212 56,170 56,86"
      fill="none"
      stroke="#65bbe5"
      strokeWidth="12"
      strokeLinejoin="round"
    />
    <polygon points="128,44 200,86 128,128 56,86" fill="#65bbe5" fillOpacity="0.25" />
    <polygon points="128,128 200,86 200,170 128,212" fill="#2dd4bf" fillOpacity="0.34" />
    <path
      d="M56 128 C 88 128, 96 128, 128 128 C 160 128, 168 92, 200 86"
      stroke="#e4bb72"
      strokeWidth="8"
      strokeLinecap="round"
    />
    <circle cx="128" cy="128" r="15" fill="#222222" stroke="#65bbe5" strokeWidth="7" />
    <circle cx="128" cy="44" r="10" fill="#65bbe5" />
    <circle cx="200" cy="86" r="10" fill="#68c587" />
    <circle cx="56" cy="170" r="10" fill="#e4bb72" />
  </svg>
);
