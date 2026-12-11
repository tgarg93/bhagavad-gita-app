import { useEffect, useState } from 'react';
import aiConsentService from '../services/aiConsentService';

/** Live view of the AI-consent decision. `loaded` is false until storage is read. */
export function useAiConsent(): { loaded: boolean; granted: boolean } {
  const [state, setState] = useState(() => ({
    loaded: false,
    granted: aiConsentService.isGranted(),
  }));
  useEffect(() => {
    let alive = true;
    aiConsentService.load().then(granted => {
      if (alive) setState({ loaded: true, granted });
    });
    const unsubscribe = aiConsentService.subscribe(granted => {
      if (alive) setState({ loaded: true, granted });
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);
  return state;
}
