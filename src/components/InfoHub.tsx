import React from 'react';
import AboutPage, { type AboutPageProps } from './about/AboutPage';

/** The About tab (lazy-loaded by App). The page itself lives in src/components/about. */
export type InfoHubProps = AboutPageProps;

export default function InfoHub(props: InfoHubProps) {
  return <AboutPage {...props} />;
}
