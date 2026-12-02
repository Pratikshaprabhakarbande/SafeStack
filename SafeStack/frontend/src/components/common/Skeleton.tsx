import React from 'react';

interface SkeletonProps {
  className?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({ className = '' }) => (
  <div
    className={`animate-pulse bg-secondary-200/80 rounded ${className}`}
    aria-hidden="true"
  />
);

export const MetricCardsSkeleton: React.FC = () => (
  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-center">
    {[...Array(6)].map((_, i) => (
      <div key={i} className="bg-secondary-50 border border-secondary-200 rounded-lg p-3.5 space-y-2">
        <Skeleton className="h-8 w-12 mx-auto" />
        <Skeleton className="h-3 w-16 mx-auto" />
      </div>
    ))}
  </div>
);

export const ProjectListSkeleton: React.FC = () => (
  <div className="space-y-3">
    {[...Array(3)].map((_, i) => (
      <div
        key={i}
        className="border border-secondary-200 rounded-lg p-4 bg-white flex flex-col md:flex-row md:items-center justify-between gap-4"
      >
        <div className="flex items-start space-x-3">
          <Skeleton className="w-10 h-10 rounded-lg" />
          <div className="space-y-2">
            <div className="flex items-center space-x-2">
              <Skeleton className="h-5 w-36" />
              <Skeleton className="h-4 w-12 rounded" />
            </div>
            <Skeleton className="h-3 w-48" />
          </div>
        </div>
        <div className="flex items-center space-x-3">
          <Skeleton className="h-6 w-20 rounded-full" />
          <Skeleton className="h-8 w-24 rounded" />
        </div>
      </div>
    ))}
  </div>
);

export const VulnerabilityListSkeleton: React.FC = () => (
  <div className="space-y-3">
    {[...Array(3)].map((_, i) => (
      <div key={i} className="border border-secondary-200 rounded-lg p-4 bg-white space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center space-x-3">
            <Skeleton className="h-5 w-20 rounded-full" />
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-4 w-16" />
          </div>
          <div className="flex items-center space-x-2">
            <Skeleton className="h-7 w-20 rounded" />
            <Skeleton className="h-7 w-28 rounded" />
            <Skeleton className="h-7 w-16 rounded" />
          </div>
        </div>
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
      </div>
    ))}
  </div>
);

export default Skeleton;
