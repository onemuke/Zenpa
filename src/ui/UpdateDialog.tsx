import { APP_VERSION } from '../data/model'
import { dismissUpdateVersion, openUpdateUrl, type ReleaseUpdate } from '../native/update'
import { Sheet } from './controls'

export function UpdateDialog({ update, close }: { update: ReleaseUpdate; close: () => void }) {
  const hasSeparatePage = update.downloadUrl !== update.pageUrl

  function later() {
    dismissUpdateVersion(update.version)
    close()
  }

  function goUpdate() {
    openUpdateUrl(update.downloadUrl)
    close()
  }

  return (
    <Sheet title={`发现新版本 v${update.version}`} close={later} compact>
      <div className="sheet-scroll confirm-body update-dialog-body">
        <div className="update-version-compare">
          <span>当前 v{APP_VERSION}</span>
          <span aria-hidden="true">→</span>
          <strong>最新 v{update.version}</strong>
        </div>
        {update.notes && <p className="update-notes">{update.notes}</p>}
        {hasSeparatePage && (
          <button type="button" className="update-page-link" onClick={() => openUpdateUrl(update.pageUrl)}>
            前往 GitHub 发布页查看
          </button>
        )}
      </div>
      <footer className="sheet-footer">
        <button type="button" className="secondary-button" onClick={later}>稍后再说</button>
        <button type="button" className="primary-button" onClick={goUpdate}>前往更新</button>
      </footer>
    </Sheet>
  )
}
