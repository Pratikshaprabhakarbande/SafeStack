import React, { useState } from 'react';
import { HelpCircle } from 'lucide-react';

interface TooltipProps {
  content: string;
  children?: React.ReactNode;
  showIcon?: boolean;
  className?: string;
}

export const Tooltip: React.FC<TooltipProps> = ({
  content,
  children,
  showIcon = false,
  className = '',
}) => {
  const [isVisible, setIsVisible] = useState(false);

  return (
    <span
      className={`relative inline-flex items-center cursor-help group ${className}`}
      onMouseEnter={() => setIsVisible(true)}
      onMouseLeave={() => setIsVisible(false)}
      onFocus={() => setIsVisible(true)}
      onBlur={() => setIsVisible(false)}
      tabIndex={0}
      role="tooltip"
      aria-label={content}
    >
      {children}
      {showIcon && (
        <HelpCircle className="w-3.5 h-3.5 ml-1 text-secondary-400 group-hover:text-primary-500 transition-colors" />
      )}
      {isVisible && (
        <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-max max-w-xs p-2.5 bg-secondary-900 text-white text-xs rounded-lg shadow-xl z-50 pointer-events-none transition-opacity duration-150 border border-secondary-700 leading-snug">
          {content}
          <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-secondary-900" />
        </span>
      )}
    </span>
  );
};

export default Tooltip;
