import { useCallback, useEffect, useState } from 'react';
import { Loader2, AlertTriangle } from 'lucide-react';
import { api } from './api';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { OverviewPage } from './pages/OverviewPage';
import { TimetablePage } from './pages/TimetablePage';
import { RescueCenterPage } from './pages/RescueCenterPage';
import { ResourcesPage } from './pages/ResourcesPage';
import { HistoryPage } from './pages/HistoryPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { SettingsPage } from './pages/SettingsPage';
import { FacultyAdminPage } from './pages/FacultyAdminPage';
import { RoomsAdminPage } from './pages/RoomsAdminPage';
import { AvailabilityMatrixPage } from './pages/AvailabilityMatrixPage';

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [stats, setStats] = useState(null);
  const [timetable, setTimetable] = useState([]);
  const [resources, setResources] = useState(null);
  const [disruptions, setDisruptions] = useState([]);
  const [versions, setVersions] = useState([]);
  const [notifications, setNotifications] = useState([]);

  const [pendingRescuePrompt, setPendingRescuePrompt] = useState('');
  const [undoLoading, setUndoLoading] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = (msg, tone = 'success') => {
    setToast({ msg, tone });
    setTimeout(() => setToast(null), 3200);
  };

  const refreshAll = useCallback(async () => {
    try {
      const [s, tt, res, dis, ver, notif] = await Promise.all([
        api.getStats(),
        api.getTimetable(),
        api.getResources(),
        api.getDisruptionHistory(),
        api.getTimetableHistory(),
        api.getNotifications(),
      ]);
      setStats(s);
      setTimetable(tt);
      setResources(res);
      setDisruptions(dis);
      setVersions(ver);
      setNotifications(notif);
      setLoadError('');
    } catch (err) {
      setLoadError(err.message || 'Failed to load ClassRescue data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleQuickRescue = (prompt) => {
    setPendingRescuePrompt(prompt);
    setActiveTab('rescue');
  };

  const handleUndo = async () => {
    setUndoLoading(true);
    try {
      const res = await api.undoLastChange();
      await refreshAll();
      showToast(res.message, 'success');
    } catch (err) {
      showToast(err.message, 'danger');
    } finally {
      setUndoLoading(false);
    }
  };

  return (
    <div className="h-screen w-full flex overflow-hidden bg-canvas">
      <Sidebar
        activeTab={activeTab}
        onSelect={setActiveTab}
        stats={stats}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <TopBar
          activeTab={activeTab}
          stats={stats}
          notificationCount={notifications.length}
          onOpenMobile={() => setMobileOpen(true)}
          onNavigate={setActiveTab}
          onUndo={handleUndo}
          undoLoading={undoLoading}
        />

        <main className="flex-1 overflow-y-auto px-4 py-5 lg:px-6">
          <div className="max-w-[1440px] mx-auto">
            {toast && (
              <div
                className={`mb-4 rounded-md border px-4 py-2.5 text-[12px] font-medium ${
                  toast.tone === 'danger'
                    ? 'bg-danger-soft border-red-200 text-danger'
                    : 'bg-success-soft border-emerald-200 text-success'
                }`}
              >
                {toast.msg}
              </div>
            )}

            {loading ? (
              <div className="py-24 flex flex-col items-center justify-center gap-2 text-muted text-[13px]">
                <Loader2 className="w-5 h-5 animate-spin text-royal" />
                <span>Loading ClassRescue operations data...</span>
              </div>
            ) : loadError ? (
              <div className="rounded-md border border-red-200 bg-danger-soft p-5 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-danger shrink-0 mt-0.5" />
                <div>
                  <div className="text-[14px] font-semibold text-danger">Backend Connection Error</div>
                  <p className="text-[12px] text-ink/90 mt-1">{loadError}</p>
                  <button
                    onClick={refreshAll}
                    className="mt-3 px-3 py-1.5 rounded-md bg-white border border-red-200 text-[12px] font-medium text-danger hover:bg-red-50"
                  >
                    Retry Connection
                  </button>
                </div>
              </div>
            ) : (
              <>
                {activeTab === 'overview' && (
                  <OverviewPage
                    stats={stats}
                    timetable={timetable}
                    resources={resources}
                    disruptions={disruptions}
                    versions={versions}
                    onNavigate={setActiveTab}
                    onQuickRescue={handleQuickRescue}
                  />
                )}
                {activeTab === 'timetable' && (
                  <TimetablePage
                    timetable={timetable}
                    stats={stats}
                    onUndo={handleUndo}
                    undoLoading={undoLoading}
                    onNavigate={setActiveTab}
                  />
                )}
                {activeTab === 'rescue' && (
                  <RescueCenterPage
                    initialPrompt={pendingRescuePrompt}
                    onClearInitialPrompt={() => setPendingRescuePrompt('')}
                    stats={stats}
                    onDataUpdated={refreshAll}
                    onNavigate={setActiveTab}
                  />
                )}
                {activeTab === 'resources' && (
                  <ResourcesPage resources={resources} onDataUpdated={refreshAll} />
                )}
                {activeTab === 'history' && (
                  <HistoryPage
                    disruptions={disruptions}
                    versions={versions}
                    onUndo={handleUndo}
                    undoLoading={undoLoading}
                    onDataUpdated={refreshAll}
                  />
                )}
                {activeTab === 'notifications' && (
                  <NotificationsPage
                    notifications={notifications}
                    timetable={timetable}
                    onDataUpdated={refreshAll}
                  />
                )}
                {activeTab === 'settings' && (
                  <SettingsPage
                    stats={stats}
                    timetable={timetable}
                    resources={resources}
                    onDataUpdated={refreshAll}
                  />
                )}
                {activeTab === 'admin-faculty' && (
                  <FacultyAdminPage onDataUpdated={refreshAll} />
                )}
                {activeTab === 'admin-classrooms' && (
                  <RoomsAdminPage mode="classroom" onDataUpdated={refreshAll} />
                )}
                {activeTab === 'admin-labs' && (
                  <RoomsAdminPage mode="lab" onDataUpdated={refreshAll} />
                )}
                {activeTab === 'admin-availability' && (
                  <AvailabilityMatrixPage onDataUpdated={refreshAll} />
                )}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
