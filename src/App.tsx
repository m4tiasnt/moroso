import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { SANDBOX_GROUP_ID } from './data/demoGroup';
import { useLocalPreferences } from './hooks/useLocalPreferences';
import { GroupPage } from './pages/GroupPage';
import { HomePage } from './pages/HomePage';

function SandboxRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/g/${SANDBOX_GROUP_ID}${search}`} replace />;
}

export function App() {
  useLocalPreferences();

  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/demo" element={<GroupPage demoMode />} />
      <Route path="/sandbox" element={<SandboxRedirect />} />
      <Route path="/g/:groupId" element={<GroupPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
