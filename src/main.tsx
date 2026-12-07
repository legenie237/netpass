import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { demarrerTheme } from './v2/theme';

demarrerTheme();

createRoot(document.getElementById('root')!).render(<App />);
