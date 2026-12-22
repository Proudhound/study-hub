import { createRoot } from 'react-dom/client';
import { App } from './App';
import '../../../packages/ui/src/tokens.css';
import './styles.css';

const theme = window.matchMedia('(prefers-color-scheme: dark)');
const setTheme = () => { document.documentElement.dataset.theme = theme.matches ? 'dark' : 'light'; };
setTheme();
theme.addEventListener('change', setTheme);
createRoot(document.getElementById('root')!).render(<App />);
