// MUST run first: verbatim teki.gg Display-P3 wide-gamut ColorManagement & THREE.Color patch (94007, 65710)
import './lib/displayP3';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
