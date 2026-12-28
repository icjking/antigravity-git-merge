import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ConflictFileItem, RepoConflictSession } from '../../shared/types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  ChevronIcon,
  EyeIcon,
  FileTypeIcon,
  FolderIcon,
  GreenCheckIcon,
  MagicWandIcon,
  RedCrossIcon,
} from '../components/Icons';
import { postMessage, useExtensionMessages } from '../vscodeApi';
import './conflicts.css';

interface ContextMenuState {
  x: number;
  y: number;
  file: ConflictFileItem;
}

function statusClass(status: ConflictFileItem['yoursStatus']): string {
  if (status === 'Deleted') return 'conflicts-status-cell conflicts-status-deleted';
  if (status === 'Added') return 'conflicts-status-cell conflicts-status-added';
  if (status === 'Binary') return 'conflicts-status-cell conflicts-status-binary';
  return 'conflicts-status-cell';
}

export const ConflictsApp: React.FC = () => {
  const [sessions, setSessions] = useState<RepoConflictSession[]>([]);
  const [selectedRepoPath, setSelectedRepoPath] = useState<string | null>(null);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [unresolvedExpanded, setUnresolvedExpanded] = useState(true);
  const [resolvedExpanded, setResolvedExpanded] = useState(true);
  const [groupByDir, setGroupByDir] = useState(false);
  const [hideResolved, setHideResolved] = useState(false);
  const [eyeMenuOpen, setEyeMenuOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [binaryModalFile, setBinaryModalFile] = useState<ConflictFileItem | null>(null);
  const [toast, setToast] = useState<{
    level: 'info' | 'warning' | 'error';
    message: string;
  } | null>(null);

  const eyeWrapRef = useRef<HTMLDivElement | null>(null);

  useExtensionMessages((msg) => {
    if (msg.type === 'conflicts:state') {
      setSessions(msg.sessions);
      setSelectedRepoPath(msg.selectedRepoPath);
    } else if (msg.type === 'conflicts:toast') {
      setToast({ level: msg.level, message: msg.message });
    }
  });

  useEffect(() => {
    postMessage({ type: 'conflicts:ready' });
  }, []);

  // Dismiss menus on outside click or Escape
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (eyeWrapRef.current && !eyeWrapRef.current.contains(e.target as Node)) {
        setEyeMenuOpen(false);
      }
      setContextMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEyeMenuOpen(false);
        setContextMenu(null);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const activeSession = useMemo(
    () =>
      sessions.find((s) => s.repoPath === selectedRepoPath) ?? sessions[0] ?? null,
    [sessions, selectedRepoPath],
  );

  const unresolvedFiles = useMemo(
    () => activeSession?.files.filter((f) => !f.resolved) ?? [],
    [activeSession],
  );

  const resolvedFiles = useMemo(
    () => activeSession?.files.filter((f) => f.resolved) ?? [],
    [activeSession],
  );

  const visibleFlatFiles = useMemo(() => {
    const list: ConflictFileItem[] = [];
    if (unresolvedExpanded) {
      list.push(...unresolvedFiles);
    }
    if (!hideResolved && resolvedExpanded) {
      list.push(...resolvedFiles);
    }
    return list;
  }, [unresolvedExpanded, resolvedExpanded, hideResolved, unresolvedFiles, resolvedFiles]);

  useEffect(() => {
    if (!activeSession) {
      setSelectedFilePath(null);
      return;
    }
    if (
      selectedFilePath &&
      activeSession.files.some((f) => f.path === selectedFilePath)
    ) {
      return;
    }
    setSelectedFilePath(unresolvedFiles[0]?.path ?? resolvedFiles[0]?.path ?? null);
  }, [activeSession, selectedFilePath, unresolvedFiles, resolvedFiles]);

  const selectedFile = useMemo(
    () => activeSession?.files.find((f) => f.path === selectedFilePath) ?? null,
    [activeSession, selectedFilePath],
  );

  const openMergeForFile = (file: ConflictFileItem) => {
    if (!activeSession) return;
    if (file.isBinary) {
      setBinaryModalFile(file);
      return;
    }
    postMessage({
      type: 'conflicts:openMerge',
      repoPath: activeSession.repoPath,
      filePath: file.path,
    });
  };

  const handleListKeyDown = (e: React.KeyboardEvent) => {
    if (visibleFlatFiles.length === 0) return;
    const idx = visibleFlatFiles.findIndex((f) => f.path === selectedFilePath);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = visibleFlatFiles[(idx + 1) % visibleFlatFiles.length];
      setSelectedFilePath(next.path);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev =
        visibleFlatFiles[(idx - 1 + visibleFlatFiles.length) % visibleFlatFiles.length];
      setSelectedFilePath(prev.path);
    } else if (e.key === 'Enter' && selectedFile) {
      e.preventDefault();
      openMergeForFile(selectedFile);
    }
  };

  const renderFileRow = (file: ConflictFileItem, grouped: boolean) => {
    const isSelected = file.path === selectedFilePath;
    return (
      <div
        key={`${file.resolved ? 'r' : 'u'}:${file.path}`}
        role="row"
        aria-selected={isSelected}
        className={`conflicts-file-row${isSelected ? ' selected' : ''}`}
        onClick={() => setSelectedFilePath(file.path)}
        onDoubleClick={() => openMergeForFile(file)}
        onContextMenu={(e) => {
          e.preventDefault();
          setSelectedFilePath(file.path);
          setContextMenu({
            x: Math.min(e.clientX, window.innerWidth - 190),
            y: Math.min(e.clientY, window.innerHeight - 150),
            file,
          });
        }}
      >
        <div className={`conflicts-file-cell${grouped ? ' grouped' : ''}`}>
          <FileTypeIcon fileName={file.fileName} isBinary={file.isBinary} />
          <span className="conflicts-file-name">{file.fileName}</span>
          {!grouped && file.dirPath && (
            <span className="conflicts-file-dir">{file.dirPath}</span>
          )}
          {file.hasDraft && !file.resolved && (
            <span className="conflicts-draft-pill">Draft</span>
          )}
        </div>
        <span className={statusClass(file.yoursStatus)}>{file.yoursStatus}</span>
        <span className={statusClass(file.theirsStatus)}>{file.theirsStatus}</span>
        <button
          type="button"
          className="conflicts-row-menu-btn"
          aria-label={`Actions for ${file.fileName}`}
          title="Actions"
          onClick={(e) => {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            setSelectedFilePath(file.path);
            setContextMenu({
              x: Math.max(8, rect.right - 180),
              y: Math.min(rect.bottom + 4, window.innerHeight - 150),
              file,
            });
          }}
        >
          ⋮
        </button>
      </div>
    );
  };

  const renderGroupContent = (files: ConflictFileItem[]) => {
    if (!groupByDir) {
      return files.map((f) => renderFileRow(f, false));
    }
    const byDir = new Map<string, ConflictFileItem[]>();
    for (const f of files) {
      const key = f.dirPath || '.';
      const arr = byDir.get(key) ?? [];
      arr.push(f);
      byDir.set(key, arr);
    }
    return Array.from(byDir.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dir, items]) => (
        <React.Fragment key={dir}>
          <div className="conflicts-dir-row">
            <FolderIcon />
            <span>{dir}</span>
          </div>
          {items.map((item) => renderFileRow(item, true))}
        </React.Fragment>
      ));
  };

  const canFinish =
    Boolean(activeSession) && unresolvedFiles.length === 0;

  return (
    <div className="conflicts-viewport">
      <div className="conflicts-card">
        <div className="conflicts-titlebar">
          <span className="conflicts-titlebar-text">Conflicts</span>
          {sessions.length > 1 && activeSession && (
            <select
              className="conflicts-repo-select"
              aria-label="Select repository"
              value={activeSession.repoPath}
              onChange={(e) => {
                setSelectedRepoPath(e.target.value);
                postMessage({ type: 'conflicts:selectRepo', repoPath: e.target.value });
              }}
            >
              {sessions.map((s) => (
                <option key={s.repoPath} value={s.repoPath}>
                  {s.repoName} ({s.files.filter((f) => !f.resolved).length})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="conflicts-body">
          {activeSession ? (
            <>
              <p className="conflicts-subtitle">
                {activeSession.bannerParts.prefix}
                <strong>{activeSession.bannerParts.primaryRef}</strong>
                {activeSession.bannerParts.middle}
                {activeSession.bannerParts.secondaryRef && (
                  <strong>{activeSession.bannerParts.secondaryRef}</strong>
                )}
              </p>

              <div className="conflicts-toolbar" role="toolbar" aria-label="Conflicts actions">
                <button
                  type="button"
                  className="jb-btn"
                  disabled={unresolvedFiles.length === 0}
                  onClick={() =>
                    postMessage({
                      type: 'conflicts:resolveAllSimple',
                      repoPath: activeSession.repoPath,
                    })
                  }
                >
                  <MagicWandIcon />
                  <span>Resolve All Simple Conflicts</span>
                </button>

                <div className="conflicts-eye-wrap" ref={eyeWrapRef}>
                  <button
                    type="button"
                    className="jb-icon-btn"
                    aria-label="View options"
                    aria-haspopup="menu"
                    aria-expanded={eyeMenuOpen}
                    title="View Options"
                    onClick={() => setEyeMenuOpen((v) => !v)}
                  >
                    <EyeIcon />
                  </button>
                  {eyeMenuOpen && (
                    <div className="conflicts-dropdown" role="menu" aria-label="View options">
                      <button
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={groupByDir}
                        className="conflicts-dropdown-item"
                        onClick={() => {
                          setGroupByDir((v) => !v);
                          setEyeMenuOpen(false);
                        }}
                      >
                        <span className="conflicts-dropdown-check">{groupByDir ? '✓' : ''}</span>
                        <span>Group by Directory</span>
                      </button>
                      <button
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={hideResolved}
                        className="conflicts-dropdown-item"
                        onClick={() => {
                          setHideResolved((v) => !v);
                          setEyeMenuOpen(false);
                        }}
                      >
                        <span className="conflicts-dropdown-check">{hideResolved ? '✓' : ''}</span>
                        <span>Hide Resolved Files</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {toast && (
                <div className={`jb-toast jb-toast-${toast.level}`} role="status">
                  <span>{toast.message}</span>
                  <button
                    type="button"
                    className="jb-icon-btn"
                    aria-label="Dismiss message"
                    onClick={() => setToast(null)}
                  >
                    ×
                  </button>
                </div>
              )}

              <div
                className="conflicts-table-wrap"
                role="grid"
                aria-label="Conflicted files"
                tabIndex={0}
                onKeyDown={handleListKeyDown}
              >
                <div className="conflicts-col-header" role="row">
                  <span role="columnheader" />
                  <span role="columnheader">Yours ({activeSession.yoursBranch})</span>
                  <span role="columnheader">Theirs ({activeSession.theirsBranch})</span>
                  <span role="columnheader" />
                </div>

                <div className="conflicts-rows jb-scroller">
                  {unresolvedFiles.length > 0 && (
                    <>
                      <button
                        type="button"
                        className="conflicts-group-row"
                        aria-expanded={unresolvedExpanded}
                        onClick={() => setUnresolvedExpanded((v) => !v)}
                      >
                        <ChevronIcon expanded={unresolvedExpanded} />
                        <RedCrossIcon />
                        <span className="conflicts-group-title">Unresolved</span>
                        <span className="conflicts-group-count">
                          {unresolvedFiles.length}{' '}
                          {unresolvedFiles.length === 1 ? 'file' : 'files'}
                        </span>
                      </button>
                      {unresolvedExpanded && renderGroupContent(unresolvedFiles)}
                    </>
                  )}

                  {!hideResolved && resolvedFiles.length > 0 && (
                    <>
                      <button
                        type="button"
                        className="conflicts-group-row"
                        aria-expanded={resolvedExpanded}
                        onClick={() => setResolvedExpanded((v) => !v)}
                      >
                        <ChevronIcon expanded={resolvedExpanded} />
                        <GreenCheckIcon />
                        <span className="conflicts-group-title">Resolved</span>
                        <span className="conflicts-group-count">
                          {resolvedFiles.length}{' '}
                          {resolvedFiles.length === 1 ? 'file' : 'files'}
                        </span>
                      </button>
                      {resolvedExpanded && renderGroupContent(resolvedFiles)}
                    </>
                  )}

                  {unresolvedFiles.length === 0 && resolvedFiles.length === 0 && (
                    <div className="conflicts-empty">
                      <GreenCheckIcon size={24} />
                      <div>All conflicts in this repository are resolved.</div>
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="conflicts-empty">
              <GreenCheckIcon size={28} />
              <div>No merge conflicts detected in the current workspace.</div>
            </div>
          )}
        </div>

        <div className="conflicts-footer">
          <button
            type="button"
            className="jb-btn"
            onClick={() => postMessage({ type: 'conflicts:close' })}
          >
            Close
          </button>
          <button
            type="button"
            className={`jb-btn${canFinish ? ' jb-btn-primary' : ''}`}
            disabled={!canFinish}
            onClick={() =>
              activeSession &&
              postMessage({ type: 'conflicts:finish', repoPath: activeSession.repoPath })
            }
          >
            Accept and Finish
          </button>
          <button
            type="button"
            className={`jb-btn${!canFinish ? ' jb-btn-primary' : ''}`}
            disabled={!selectedFile}
            onClick={() => selectedFile && openMergeForFile(selectedFile)}
          >
            Resolve Manually
          </button>
        </div>
      </div>

      {contextMenu && activeSession && (
        <div
          className="conflicts-context-menu"
          role="menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            className="conflicts-dropdown-item"
            onClick={() => {
              const target = contextMenu.file;
              setContextMenu(null);
              openMergeForFile(target);
            }}
          >
            Resolve Manually...
          </button>
          <div className="conflicts-context-sep" />
          <button
            type="button"
            role="menuitem"
            className="conflicts-dropdown-item"
            onClick={() => {
              const target = contextMenu.file;
              setContextMenu(null);
              postMessage({
                type: 'conflicts:acceptSide',
                repoPath: activeSession.repoPath,
                filePath: target.path,
                side: 'yours',
              });
            }}
          >
            Accept Yours ({activeSession.yoursBranch})
          </button>
          <button
            type="button"
            role="menuitem"
            className="conflicts-dropdown-item"
            onClick={() => {
              const target = contextMenu.file;
              setContextMenu(null);
              postMessage({
                type: 'conflicts:acceptSide',
                repoPath: activeSession.repoPath,
                filePath: target.path,
                side: 'theirs',
              });
            }}
          >
            Accept Theirs ({activeSession.theirsBranch})
          </button>
          <div className="conflicts-context-sep" />
          <button
            type="button"
            role="menuitem"
            className="conflicts-dropdown-item"
            onClick={() => {
              const target = contextMenu.file;
              setContextMenu(null);
              postMessage({
                type: 'conflicts:openInEditor',
                repoPath: activeSession.repoPath,
                filePath: target.path,
              });
            }}
          >
            Open File in Editor
          </button>
        </div>
      )}

      <ConfirmDialog
        open={binaryModalFile !== null}
        title={`Resolve Binary Conflict: ${binaryModalFile?.fileName ?? ''}`}
        message={
          <div>
            <p style={{ margin: '0 0 8px' }}>
              Binary files cannot be merged line-by-line. Choose which version to keep for{' '}
              <strong>{binaryModalFile?.path}</strong>:
            </p>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              <div>
                Yours ({activeSession?.yoursBranch}): {binaryModalFile?.yoursStatus}{' '}
                {binaryModalFile?.snapshot?.yoursOid
                  ? `(${binaryModalFile.snapshot.yoursOid.slice(0, 7)})`
                  : ''}
              </div>
              <div>
                Theirs ({activeSession?.theirsBranch}): {binaryModalFile?.theirsStatus}{' '}
                {binaryModalFile?.snapshot?.theirsOid
                  ? `(${binaryModalFile.snapshot.theirsOid.slice(0, 7)})`
                  : ''}
              </div>
            </div>
          </div>
        }
        actions={[
          { id: '__cancel__', label: 'Cancel', autoFocus: true },
          { id: 'yours', label: 'Accept Yours', variant: 'primary' },
          { id: 'theirs', label: 'Accept Theirs', variant: 'default' },
        ]}
        onCancel={() => setBinaryModalFile(null)}
        onAction={(actionId) => {
          if (binaryModalFile && activeSession && (actionId === 'yours' || actionId === 'theirs')) {
            postMessage({
              type: 'conflicts:acceptSide',
              repoPath: activeSession.repoPath,
              filePath: binaryModalFile.path,
              side: actionId,
            });
          }
          setBinaryModalFile(null);
        }}
      />
    </div>
  );
};
