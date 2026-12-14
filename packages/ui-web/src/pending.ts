import { createContext } from 'react';

/**
 * True from the moment a screen action sends a request until its reply is in. Buttons stop taking
 * presses meanwhile, so a second press cannot start a second request.
 */
export const PendingContext = createContext(false);
