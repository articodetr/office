import { useEffect } from 'react';
import { useStore } from './sim/store';
import { AgentPanel } from './ui/AgentPanel';
import { ArchiveModal, ViewerModal } from './ui/Archive';
import { ApprovalCard } from './ui/ApprovalCard';
import { ChatPanel } from './ui/ChatPanel';
import { ControlDock } from './ui/ControlDock';
import { OpsPanel } from './ui/OpsPanel';
import { RecordingControls, RecordingHUD } from './ui/Recording';
import { ReportModal } from './ui/ReportModal';
import { SettingsModal } from './ui/SettingsModal';
import { Stage } from './ui/Stage';
import { TopBar } from './ui/TopBar';
import { useShortcuts } from './ui/useShortcuts';

export function App() {
  const { recording, hideUI, selected } = useStore((s) => ({ recording: s.ui.recording, hideUI: s.ui.hideUI, selected: s.selected }));
  useShortcuts();
  useEffect(() => {
    document.documentElement.dataset.recording = recording ? '1' : '0';
  }, [recording]);

  return (
    <>
      <Stage>
        {recording && (
          <>
            <RecordingHUD />
            <ApprovalCard recording />
            <AgentPanel inStage />
            <ReportModal recording />
          </>
        )}
      </Stage>
      {!recording && !hideUI && (
        <>
          <TopBar />
          <ChatPanel />
          {!selected && <OpsPanel />}
          <AgentPanel />
          <ControlDock />
        </>
      )}
      {!recording && (
        <>
          <ApprovalCard />
          <ReportModal />
        </>
      )}
      {recording && <RecordingControls />}
      <SettingsModal />
      <ArchiveModal />
      <ViewerModal />
    </>
  );
}
