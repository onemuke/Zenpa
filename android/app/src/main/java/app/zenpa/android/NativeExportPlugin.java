package app.zenpa.android;

import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import android.os.Environment;

@CapacitorPlugin(name = "NativeExport")
public class NativeExportPlugin extends Plugin {
    @PluginMethod
    public void shareFile(PluginCall call) {
        String filename = call.getString("filename");
        String mime = call.getString("mime", "application/octet-stream");
        String title = call.getString("title", "分享文件");
        if (filename == null || !filename.equals(new File(filename).getName()) ||
                !(filename.endsWith(".zip") || filename.endsWith(".csv"))) {
            call.reject("导出文件名无效");
            return;
        }
        try {
            Context context = getContext();
            File dir = Boolean.TRUE.equals(call.getBoolean("cached"))
                ? new File(context.getCacheDir(), "exports")
                : new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), "Zenpa");
            File target = new File(dir, filename).getCanonicalFile();
            if (!dir.getCanonicalFile().equals(target.getParentFile()) || !target.isFile()) {
                call.reject("找不到导出文件");
                return;
            }
            Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", target);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mime);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.putExtra(Intent.EXTRA_SUBJECT, filename);
            send.setClipData(ClipData.newRawUri(filename, uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(send, title);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if (getActivity() != null) {
                getActivity().startActivity(chooser);
            } else {
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(chooser);
            }
            JSObject result = new JSObject();
            result.put("filename", filename);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("调起系统分享失败：" + error.getMessage(), error);
        }
    }
}
