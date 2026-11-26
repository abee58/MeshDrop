import React from 'react';
import {Laptop, Monitor, Smartphone, Tablet} from 'lucide-react';
import type {PlatformType} from '../types';

export const PlatformIcon: React.FC<{platform: PlatformType; className?: string}> = ({
  platform,
  className = 'h-4 w-4',
}) => {
  switch (platform) {
    case 'android':
      return <Smartphone className={className} />;
    case 'ios':
      return <Tablet className={className} />;
    case 'macos':
      return <Laptop className={className} />;
    case 'windows':
    case 'linux':
    default:
      return <Monitor className={className} />;
  }
};
