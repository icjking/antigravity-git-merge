import React from 'react';

export const MagicWandIcon: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M2.5 13.5L9.5 6.5M9.5 6.5L11.5 4.5M9.5 6.5L7.5 4.5M11.5 4.5L13.5 2.5"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
    />
    <path
      d="M5 2V3.8M4.1 2.9H5.9M13.2 8.2V10M12.3 9.1H14.1M8.2 1.8V3M7.6 2.4H8.8"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
  </svg>
);

export const EyeIcon: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M1.5 8C2.9 5.3 5.2 4 8 4C10.8 4 13.1 5.3 14.5 8C13.1 10.7 10.8 12 8 12C5.2 12 2.9 10.7 1.5 8Z"
      stroke="currentColor"
      strokeWidth="1.25"
    />
    <circle cx="8" cy="8" r="2" stroke="currentColor" strokeWidth="1.25" />
  </svg>
);

export const LockIcon: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="3.5" y="7" width="9" height="6.5" rx="1.2" stroke="currentColor" strokeWidth="1.25" />
    <path
      d="M5.5 7V5.2C5.5 3.7 6.6 2.5 8 2.5C9.4 2.5 10.5 3.7 10.5 5.2V7"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
    />
  </svg>
);

export const GearIcon: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="8" cy="8" r="2.2" stroke="currentColor" strokeWidth="1.25" />
    <path
      d="M8 2V3.6M8 12.4V14M2 8H3.6M12.4 8H14M3.75 3.75L4.9 4.9M11.1 11.1L12.25 12.25M12.25 3.75L11.1 4.9M4.9 11.1L3.75 12.25"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
    />
  </svg>
);

export const ArrowUpIcon: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M8 12.5V3.5M8 3.5L4.5 7M8 3.5L11.5 7"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ArrowDownIcon: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M8 3.5V12.5M8 12.5L4.5 9M8 12.5L11.5 9"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const UndoIcon: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M4.2 6.2H9.8C11.7 6.2 13 7.5 13 9.3C13 11.1 11.7 12.4 9.8 12.4H6.5"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
    />
    <path
      d="M6.4 3.8L3.8 6.2L6.4 8.6"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ChevronIcon: React.FC<{ expanded: boolean; size?: number }> = ({
  expanded,
  size = 12,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 12 12"
    fill="none"
    aria-hidden="true"
    style={{
      transform: expanded ? 'rotate(90deg)' : 'rotate(0deg)',
      transition: 'transform 100ms ease',
    }}
  >
    <path
      d="M4.2 2.5L7.8 6L4.2 9.5"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const RedCrossIcon: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M4.2 4.2L11.8 11.8M11.8 4.2L4.2 11.8"
      stroke="#f75464"
      strokeWidth="1.65"
      strokeLinecap="round"
    />
  </svg>
);

export const GreenCheckIcon: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M3.2 8.4L6.4 11.5L12.8 4.5"
      stroke="#6aab73"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const FolderIcon: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M2 4.2C2 3.5 2.5 3 3.2 3H6.2L7.5 4.4H12.8C13.5 4.4 14 4.9 14 5.6V11.8C14 12.5 13.5 13 12.8 13H3.2C2.5 13 2 12.5 2 11.8V4.2Z"
      stroke="#868a91"
      strokeWidth="1.2"
      fill="rgba(134,138,145,0.14)"
    />
  </svg>
);

export const DoubleChevronRightIcon: React.FC<{ size?: number }> = ({ size = 12 }) => (
  <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path
      d="M2.2 2.5L5.7 6L2.2 9.5M6.3 2.5L9.8 6L6.3 9.5"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const DoubleChevronLeftIcon: React.FC<{ size?: number }> = ({ size = 12 }) => (
  <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path
      d="M9.8 2.5L6.3 6L9.8 9.5M5.7 2.5L2.2 6L5.7 9.5"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const DismissCrossIcon: React.FC<{ size?: number }> = ({ size = 11 }) => (
  <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path
      d="M2.8 2.8L9.2 9.2M9.2 2.8L2.8 9.2"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
    />
  </svg>
);

export const FileTypeIcon: React.FC<{ fileName: string; isBinary?: boolean }> = ({
  fileName,
  isBinary,
}) => {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';

  if (isBinary) {
    return (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="2.5" y="2" width="11" height="12" rx="1.5" stroke="#9aa0a6" strokeWidth="1.2" />
        <text x="4.5" y="10.8" fill="#9aa0a6" fontSize="6.5" fontWeight="700" fontFamily="monospace">
          01
        </text>
      </svg>
    );
  }

  if (ext === 'vue') {
    return (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M1.5 2.5H4.3L8 8.9L11.7 2.5H14.5L8 13.8L1.5 2.5Z" fill="#41b883" />
        <path d="M4.3 2.5H6.4L8 5.3L9.6 2.5H11.7L8 8.9L4.3 2.5Z" fill="#35495e" />
      </svg>
    );
  }

  if (ext === 'js' || ext === 'mjs' || ext === 'cjs' || ext === 'jsx') {
    return (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="12" height="12" rx="2" fill="#d9b24c" />
        <text x="3.5" y="11.6" fill="#1e1f22" fontSize="7.5" fontWeight="800" fontFamily="sans-serif">
          JS
        </text>
      </svg>
    );
  }

  if (ext === 'ts' || ext === 'tsx') {
    return (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="12" height="12" rx="2" fill="#3574f0" />
        <text x="3.5" y="11.6" fill="#ffffff" fontSize="7.5" fontWeight="800" fontFamily="sans-serif">
          TS
        </text>
      </svg>
    );
  }

  if (ext === 'json') {
    return (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <text x="2.2" y="11.8" fill="#d5b778" fontSize="10" fontWeight="700" fontFamily="monospace">
          {'{}'}
        </text>
      </svg>
    );
  }

  if (ext === 'css' || ext === 'scss' || ext === 'less' || ext === 'sass') {
    return (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="12" height="12" rx="2" fill="#56a8f5" />
        <text x="4.5" y="11.6" fill="#1e1f22" fontSize="8.5" fontWeight="800" fontFamily="monospace">
          #
        </text>
      </svg>
    );
  }

  if (ext === 'html' || ext === 'htm' || ext === 'xml') {
    return (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M5.5 4.2L2.2 8L5.5 11.8M10.5 4.2L13.8 8L10.5 11.8"
          stroke="#cf8e6d"
          strokeWidth="1.45"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (ext === 'md') {
    return (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="2" y="3" width="12" height="10" rx="1.5" stroke="#56a8f5" strokeWidth="1.2" />
        <path d="M4.2 10.5V5.8L6.5 8.5L8.8 5.8V10.5" stroke="#56a8f5" strokeWidth="1.25" />
      </svg>
    );
  }

  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M4 2.2H9.6L12.5 5.1V13.8H4V2.2Z"
        stroke="#868a91"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path d="M9.4 2.2V5.3H12.5" stroke="#868a91" strokeWidth="1.2" />
    </svg>
  );
};
