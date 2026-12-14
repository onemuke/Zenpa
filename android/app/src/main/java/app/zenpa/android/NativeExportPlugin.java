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
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "NativeExport")
public class NativeExportPlugin extends Plugin {
    @PluginMethod
    public void shareFile(PluginCall call) {
        String filename = call.getString("filename");
        String content = call.getString("content");
        String mime = call.getString("mime", "application/octet-stream");
        String title = call.getString("title", "分享文件");
        if (filename == null || filename.trim().isEmpty() || content == null) {
            call.reject("缺少导出文件名或内容");
            return;
        }
        String safeName = filename.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
        if (safeName.isEmpty()) safeName = "zenpa-export.txt";

        try {
            Context context = getContext();
            File dir = new File(context.getCacheDir(), "exports");
            if (!dir.exists() && !dir.mkdirs()) {
                call.reject("无法创建导出缓存目录");
                return;
            }
            File target = new File(dir, safeName);
            try (FileOutputStream out = new FileOutputStream(target, false)) {
                out.write(content.getBytes(StandardCharsets.UTF_8));
                out.flush();
            }
            Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", target);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mime);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.putExtra(Intent.EXTRA_SUBJECT, safeName);
            send.setClipData(ClipData.newRawUri(safeName, uri));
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
            result.put("filename", safeName);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("调起系统分享失败：" + error.getMessage(), error);
        }
    }
}
