import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {enableTableSort} from './utils/tableSort';

enableTableSort();

createRoot(document.getElementById('root')!).render(<App />);
