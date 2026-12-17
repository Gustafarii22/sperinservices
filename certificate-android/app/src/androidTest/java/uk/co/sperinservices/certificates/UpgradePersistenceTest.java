package uk.co.sperinservices.certificates;

import android.app.Activity;
import android.app.UiAutomation;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.view.accessibility.AccessibilityNodeInfo;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.File;
import java.lang.reflect.Field;
import java.nio.file.Files;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.Assert.*;

/** Synthetic emulator data only. Never run against a user's installation. */
@RunWith(AndroidJUnit4.class)
public class UpgradePersistenceTest {
    private static final String PHOTO_ID = "cc38db6d-b934-4e8f-8940-f5b84a465189";
    private static final String PHOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
    private static final String ORIGINAL = "Upgrade preservation check";
    private static final String EDITED = "Edited after in-place upgrade";
    private static final String RECORDS = "JSON.parse(localStorage.getItem('sperin-certificates-data-v1')).certificates";

    private String js(ActivityScenario<MainActivity> scenario, String script) throws Exception {
        AtomicReference<String> result = new AtomicReference<>();
        CountDownLatch done = new CountDownLatch(1);
        scenario.onActivity(activity -> {
            try {
                Field field = MainActivity.class.getDeclaredField("webView");
                field.setAccessible(true);
                ((WebView)field.get(activity)).evaluateJavascript(script, value -> {
                    result.set(value);
                    done.countDown();
                });
            } catch (Exception e) { throw new RuntimeException(e); }
        });
        assertTrue("WebView evaluation timed out", done.await(15, TimeUnit.SECONDS));
        return result.get();
    }

    private void waitFor(ActivityScenario<MainActivity> scenario, String expression, String message) throws Exception {
        for (int i = 0; i < 60; i++) {
            if ("true".equals(js(scenario, expression))) return;
            Thread.sleep(500);
        }
        fail(message);
    }

    private void click(ActivityScenario<MainActivity> scenario, String selector) throws Exception {
        String lookup = "document.querySelector(" + JSONObject.quote(selector) + ")";
        waitFor(scenario, "!!" + lookup, "Control not rendered: " + selector);
        js(scenario, lookup + ".click()");
    }

    private void seed(ActivityScenario<MainActivity> scenario) throws Exception {
        js(scenario, """
            (()=>{
              const types=['eic','eicr','minor','emergency','smoke','pat','ev','solar','commercialFire'];
              const certificates=types.map(type=>({
                id:'upgrade-'+type,type,number:'UPGRADE-'+type,status:'Draft',
                fields:{clientName:%s,testerSerial:'UPGRADE-MFT',installationAddress:'1 QA Road\\nTest Town',
                  signature:'Retained typed signature',r1r2:'0.21',r2:'N/A',zs:'0.43'},
                tables:{circuits:[{id:'c-'+type,boardRef:'DB1',circuitNo:'1',description:'Upgrade circuit'}],
                  tests:[{boardRef:'DB1',circuitNo:'1',zs:'0.43',r1r2:'0.21',r2only:'0.18'}]}
              }));
              const jobs=[{id:'ea4daf12-fb60-42e3-a4ab-ed5943619992',assetId:'7545724e-d750-4a48-bb28-75ee0f21d4ba',
                siteName:'Retained QA job',certIds:certificates.map(c=>c.id),evidence:[{id:%s,label:'Retained QA photo'}],reminders:[]}];
              window.sperinRestoreBackup(JSON.stringify({certificates,jobs,settings:{reportSignature:%s},backupSchema:2,jobPhotos:{[%s]:%s}}))
                .then(()=>window.__upgradeSeedDone=true);
            })()
            """.formatted(JSONObject.quote(ORIGINAL), JSONObject.quote(PHOTO_ID), JSONObject.quote(PHOTO), JSONObject.quote(PHOTO_ID), JSONObject.quote(PHOTO)));
        waitFor(scenario, "window.__upgradeSeedDone===true", "Seed import did not complete");
    }

    private void assertFixture(ActivityScenario<MainActivity> scenario, String minorName) throws Exception {
        String recordsIntact = """
            (()=>{
              const c=%s;
              const types=['eic','eicr','minor','emergency','smoke','pat','ev','solar','commercialFire'];
              const jobs=window.SperinJobCentre.backup();
              const settings=JSON.parse(localStorage.getItem('sperin-certificates-settings-v1'));
              return settings.reportSignature===%s && c.length===9 && types.every(type=>c.some(x=>x.id==='upgrade-'+type && x.number==='UPGRADE-'+type &&
                x.type===type && x.fields.clientName===(type==='minor'?%s:%s) &&
                x.fields.testerSerial==='UPGRADE-MFT' && x.fields.installationAddress==='1 QA Road\\nTest Town' &&
                x.fields.signature==='Retained typed signature' && x.fields.r1r2==='0.21' && x.fields.r2==='N/A' &&
                x.tables.tests[0].zs==='0.43' && x.tables.tests[0].r1r2==='0.21' && x.tables.tests[0].r2only==='0.18')) &&
                jobs.length===1 && jobs[0].siteName==='Retained QA job' && jobs[0].evidence[0].id===%s &&
                jobs[0].certIds.length===9 && types.every(type=>jobs[0].certIds.includes('upgrade-'+type));
            })()
            """.formatted(RECORDS, JSONObject.quote(PHOTO), JSONObject.quote(minorName), JSONObject.quote(ORIGINAL), JSONObject.quote(PHOTO_ID));
        waitFor(scenario, recordsIntact, "Certificate fields, job links or evidence metadata were not retained");
        js(scenario, """
            window.__upgradePhotoOK=null;
            window.SperinJobCentre.exportPhotos(window.SperinJobCentre.backup())
                .then(photos=>window.__upgradePhotoOK=(photos[%s]===%s))
                .catch(()=>window.__upgradePhotoOK=false);
            """.formatted(JSONObject.quote(PHOTO_ID), JSONObject.quote(PHOTO)));
        waitFor(scenario, "window.__upgradePhotoOK===true", "IndexedDB evidence image bytes changed or are missing");
    }

    private void openSavedMinor(ActivityScenario<MainActivity> scenario) throws Exception {
        click(scenario, "#speed-nav [data-speed='certificates']");
        click(scenario, ".saved-cert-row[data-id='upgrade-minor'] .saved-cert-copy");
        String quick = "document.querySelector('[data-action=\"choose-entry\"][data-mode=\"quick\"]')";
        js(scenario, quick + "?.click()");
        waitFor(scenario, "!!document.querySelector('[data-field=\"clientName\"]')", "Saved minor certificate cannot be edited");
    }

    private void editBackupRestoreUndo(ActivityScenario<MainActivity> scenario) throws Exception {
        // Exercise the real mobile entry screen and native save path, not direct state editing.
        click(scenario, "[data-action='settings']");
        click(scenario, ".profile-modal [data-action='backup']");
        click(scenario, "[data-action='recovery-confirm-next']");
        click(scenario, "[data-action='recovery-confirm-do']");
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File internal = new File(app.getFilesDir(), "backups/latest.json");
        for (int i = 0; i < 40 && (!internal.isFile() || internal.length() == 0); i++) Thread.sleep(250);
        assertTrue("Native Backup did not write the file", internal.isFile());
        Uri selected = findDownload(app, "sperin-certificates-backup-%");
        assertNotNull("Native Backup did not publish to Downloads", selected);
        // Internal file can precede publication of the corresponding Downloads row.
        JSONObject backup = new JSONObject(new String(Files.readAllBytes(internal.toPath()), java.nio.charset.StandardCharsets.UTF_8));
        assertEquals(2, backup.getInt("backupSchema"));
        assertEquals(9, backup.getJSONArray("certificates").length());
        assertEquals(PHOTO, backup.getJSONObject("jobPhotos").getString(PHOTO_ID));
        assertEquals(PHOTO, backup.getJSONObject("settings").getString("reportSignature"));
        click(scenario, ".profile-modal [data-action='close-modal']");
        openSavedMinor(scenario);
        js(scenario, "(()=>{const el=document.querySelector('[data-field=\"clientName\"]'); el.value=" +
                JSONObject.quote(EDITED) + ";el.dispatchEvent(new Event('input',{bubbles:true}));})()");
        assertFixture(scenario, EDITED);

        // Simulate only the OS picker selection; native onActivityResult loads
        // the actual saved Downloads URI and runs the real restore pipeline.
        Field request = MainActivity.class.getDeclaredField("BACKUP_IMPORT_REQUEST");
        request.setAccessible(true);
        final int importRequest = request.getInt(null);
        Intent selection = new Intent().setData(selected);
        scenario.onActivity(activity -> activity.onActivityResult(importRequest, Activity.RESULT_OK, selection));
        assertFixture(scenario, ORIGINAL);
        click(scenario, "[data-action='settings']");
        click(scenario, ".profile-modal [data-action='undo-restore']");
        assertFixture(scenario, EDITED);
    }

    private Uri findDownload(Context app, String displayNameLike) throws Exception {
        for (int i = 0; i < 40; i++) {
            try (Cursor result = app.getContentResolver().query(MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                     new String[]{MediaStore.Downloads._ID},
                     MediaStore.Downloads.DISPLAY_NAME + " LIKE ? AND " + MediaStore.Downloads.IS_PENDING + "=0",
                     new String[]{displayNameLike}, MediaStore.Downloads._ID + " DESC")) {
                if (result != null && result.moveToFirst())
                    return ContentUris.withAppendedId(MediaStore.Downloads.EXTERNAL_CONTENT_URI, result.getLong(0));
            }
            Thread.sleep(250);
        }
        return null;
    }

    private boolean containsVisibleText(AccessibilityNodeInfo node, String text) {
        if (node == null) return false;
        try {
            if (node.isVisibleToUser() && text.contentEquals(node.getText() == null ? "" : node.getText())) return true;
            for (int i = 0; i < node.getChildCount(); i++) {
                if (containsVisibleText(node.getChild(i), text)) return true;
            }
            return false;
        } finally { node.recycle(); }
    }

    private boolean clickVisibleText(AccessibilityNodeInfo node, String text) {
        if (node == null) return false;
        try {
            if (node.isVisibleToUser() && node.getText() != null && text.contentEquals(node.getText())
                    && node.isClickable() && node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true;
            for (int i = 0; i < node.getChildCount(); i++) {
                if (clickVisibleText(node.getChild(i), text)) return true;
            }
            return false;
        } finally { node.recycle(); }
    }

    private void closeSystemPrintPreview(UiAutomation ui) throws Exception {
        // Send a complete key event through Android's shell input API.
        // Injecting bare key-down events via UiAutomation can be rejected.
        try (var command = new ParcelFileDescriptor.AutoCloseInputStream(
                ui.executeShellCommand("input keyevent KEYCODE_BACK"))) {
            byte[] drain = new byte[1024];
            while (command.read(drain) != -1) { /* wait for the command */ }
        }
    }

    private void verifyMinorExportOpenPrint(ActivityScenario<MainActivity> scenario) throws Exception {
        openSavedMinor(scenario);
        // Use the real mobile editor on the synthetic migrated record. A missing
        // limit is not a pass, an excessive reading must warn, and neither edit
        // is permitted to alter the originally retained measured value.
        waitFor(scenario, "!!document.querySelector('[data-field=maxZs]') && document.querySelector('[data-zs-check=minor]').textContent.includes('No maximum Zs')", "Migrated Minor Works must request a maximum Zs");
        js(scenario, "(()=>{const el=document.querySelector('[data-field=maxZs]');el.value='0.30';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));})()");
        waitFor(scenario, "document.querySelector('[data-zs-check=minor]').textContent.includes('exceeds configured maximum')", "Over-limit Zs did not produce a warning in Android");
        js(scenario, "(()=>{const el=document.querySelector('[data-field=maxZs]');el.value='1.00';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));})()");
        waitFor(scenario, "document.querySelector('[data-zs-check=minor]').textContent.includes('Not above the recorded limit') && document.querySelector('[data-field=zs]').value==='0.43'", "Zs result was changed or valid comparison not displayed");
        click(scenario, "[data-action='pdf']");
        waitFor(scenario, "!!document.querySelector('.pdf-downloaded-modal')", "Minor Works PDF export did not complete");
        var instrumentation = InstrumentationRegistry.getInstrumentation();
        Context app = instrumentation.getTargetContext();
        Uri saved = findDownload(app, "UPGRADE-minor-%-A4-grid-%.pdf");
        assertNotNull("Minor Works PDF was not exported to Downloads", saved);
        try (java.io.InputStream contents = app.getContentResolver().openInputStream(saved)) {
            assertNotNull("Cannot inspect exported PDF metadata", contents);
            String bytes = new String(contents.readAllBytes(), java.nio.charset.StandardCharsets.ISO_8859_1);
            assertTrue("Native export must use the signed A4 grid renderer",
                    bytes.contains("Sperin Minor Works A4 grid with bold field captions"));
        }
        ParcelFileDescriptor input = app.getContentResolver().openFileDescriptor(saved, "r");
        assertNotNull("Exported Minor Works PDF cannot be read", input);
        try (PdfRenderer pdf = new PdfRenderer(input)) {
            assertEquals("The record and full recipient guidance must both be present", 2, pdf.getPageCount());
            for (int index = 0; index < 2; index++) {
                try (PdfRenderer.Page page = pdf.openPage(index)) {
                    assertEquals("Expected A4 width", 595.0, page.getWidth(), 1.5);
                    assertEquals("Expected A4 height", 842.0, page.getHeight(), 1.5);
                }
            }
        }

        click(scenario, ".pdf-downloaded-modal [data-action='pdf-open']");
        boolean first = false;
        var ui = instrumentation.getUiAutomation();
        for (int i = 0; i < 40; i++) {
            if (containsVisibleText(ui.getRootInActiveWindow(), "Page 1 of 2")) { first = true; break; }
            Thread.sleep(250);
        }
        assertTrue("The actual exported Minor Works PDF did not open in the native reader", first);
        // Print directly from the native viewer so it uses the same exported URI.
        assertTrue("Print button unavailable in the native Minor Works preview",
                clickVisibleText(ui.getRootInActiveWindow(), "Print"));
        boolean printWindow = false;
        for (int i = 0; i < 40; i++) {
            AccessibilityNodeInfo root = ui.getRootInActiveWindow();
            if (root != null) {
                CharSequence name = root.getPackageName();
                printWindow = name != null && name.toString().contains("printspooler");
                root.recycle();
                if (printWindow) break;
            }
            Thread.sleep(250);
        }
        assertTrue("The Minor Works PDF did not reach the Android print preview", printWindow);
        closeSystemPrintPreview(ui);
    }

    @Test public void preservesSyntheticCertificatesAcrossUpgrade() throws Exception {
        String stage = InstrumentationRegistry.getArguments().getString("upgradeStage", "skip");
        if ("skip".equals(stage)) return;
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            waitFor(scenario, "typeof window.sperinRestoreBackup==='function'", "Bundled app failed to load");
            if ("seed".equals(stage)) seed(scenario);
            assertFixture(scenario, ("edited-reopened".equals(stage) || "minor-delivery".equals(stage)) ? EDITED : ORIGINAL);
            if ("recovery".equals(stage)) editBackupRestoreUndo(scenario);
            if ("minor-delivery".equals(stage)) verifyMinorExportOpenPrint(scenario);
        }
    }
}
