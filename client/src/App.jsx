import { BrowserRouter, Route, Routes } from 'react-router';
import Message from './components/Message.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import ConfirmationPage from './pages/ConfirmationPage.jsx';
import JoinPage from './pages/JoinPage.jsx';
import SetupPage from './pages/SetupPage.jsx';
import TicketPage from './pages/TicketPage.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <main className="container">
        <Routes>
          <Route path="/" element={<SetupPage />} />
          <Route path="/:queueId/confirmation" element={<ConfirmationPage />} />
          <Route path="/admin/:queueId" element={<AdminDashboard />} />
          <Route path="/queue/:queueId" element={<JoinPage />} />
          <Route path="/queue/:queueId/ticket/*" element={<TicketPage />} />
          <Route
            path="*"
            element={<Message title="Page not found." text="Please check the link." />}
          />
        </Routes>
      </main>
    </BrowserRouter>
  );
}
