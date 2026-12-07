import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

/**
 * One cache for every Students Showcase screen (the feed, "My projects", the review queue).
 * It lives at module level, so leaving the page and coming back shows the cached feed instead of
 * downloading it again. Only showcase code imports this file, so other pages load none of
 * TanStack Query.
 */
export const showcaseQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 2 * 60 * 1000,
      gcTime: 15 * 60 * 1000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: 1,
    },
    mutations: { retry: 0 },
  },
});

export function ShowcaseQueryProvider({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={showcaseQueryClient}>{children}</QueryClientProvider>;
}
