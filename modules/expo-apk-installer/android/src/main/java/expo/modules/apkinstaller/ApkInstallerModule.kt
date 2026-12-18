package expo.modules.apkinstaller

import android.content.Intent
import android.util.Log
import androidx.core.content.FileProvider
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class ApkInstallerModule : Module() {
  private val TAG = "ApkInstallerModule"

  override fun definition() = ModuleDefinition {
    Name("ExpoApkInstaller")

    AsyncFunction("installApk") { filePath: String ->
      try {
        val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
        val appCtx = context.applicationContext ?: throw Exception("ApplicationContext is null")

        val apkFile = File(filePath)
        Log.d(TAG, "APK path: $filePath, exists: ${apkFile.exists()}, size: ${apkFile.length()}")

        if (!apkFile.exists()) {
          return@AsyncFunction mapOf("success" to false, "error" to "APK file not found at: $filePath")
        }

        val contentUri = FileProvider.getUriForFile(
          context,
          "${context.packageName}.apkinstaller",
          apkFile
        )
        Log.d(TAG, "Content URI: $contentUri")

        val intent = Intent(Intent.ACTION_VIEW).apply {
          setDataAndType(contentUri, "application/vnd.android.package-archive")
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        context.startActivity(intent)
        Log.d(TAG, "ACTION_VIEW intent sent successfully")
        return@AsyncFunction mapOf("success" to true, "method" to "ACTION_VIEW")
      } catch (e: Exception) {
        Log.e(TAG, "installApk error", e)
        return@AsyncFunction mapOf("success" to false, "error" to (e.message ?: "Unknown error: ${e.javaClass.simpleName}"))
      }
    }
  }
}
