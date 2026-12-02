package com.abdallah.savemind;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PersistableBundle;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.HashSet;
import java.util.Set;

/**
 * Deadline reminders: one scheduled job per link, firing at 9:00 on the chosen day before the deadline,
 * and one more per link for its preparation steps, firing at 9:00 the day before each step's date.
 */
final class Reminders {

    static final String CHANNEL = "deadlines";
    private static final int JOB_BASE = 100_000;
    private static final int STEP_JOB_BASE = 200_000;
    private static final int STEP_NOTE_BASE = 300_000;
    private static final String SENT_PREFS = "step_reminders";
    private static final long DAY = 24L * 60 * 60 * 1000;

    private Reminders() {}

    /** Schedules, reschedules or cancels the reminder for one link to match its current fields. */
    static void schedule(Context context, JSONObject link) {
        if (link == null) return;
        scheduleSteps(context, link);
        JobScheduler js = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        long id = link.optLong("id");
        int jobId = (int) (JOB_BASE + id);
        long fireAt = fireTime(link);
        if (fireAt < 0) {
            js.cancel(jobId);
            return;
        }
        PersistableBundle extras = new PersistableBundle();
        extras.putLong("linkId", id);
        JobInfo.Builder b = new JobInfo.Builder(jobId, new ComponentName(context, ReminderJobService.class))
                .setPersisted(true)
                .setExtras(extras)
                .setMinimumLatency(Math.max(0, fireAt - System.currentTimeMillis()));
        try {
            js.schedule(b.build());
        } catch (RuntimeException ignored) {
            // A reminder is best effort; the deadline still shows in the app.
        }
    }

    /** Re-applies every pending reminder, e.g. after an import. */
    static void scheduleAll(Context context) {
        JSONArray links = Db.get(context).pendingReminders();
        for (int i = 0; i < links.length(); i++) schedule(context, links.optJSONObject(i));
        JSONArray all = Db.get(context).allLinks();
        for (int i = 0; i < all.length(); i++) scheduleSteps(context, all.optJSONObject(i));
    }

    // ------------------------------------------------------------------ steps

    /** Schedules the next step reminder for a link, or cancels it when no dated step is pending. */
    static void scheduleSteps(Context context, JSONObject link) {
        JobScheduler js = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        long id = link.optLong("id");
        int jobId = (int) (STEP_JOB_BASE + id);
        long next = -1;
        if (link.optLong("archived") != 1 && link.isNull("completed_at")) {
            Set<String> sent = sent(context);
            JSONArray steps = link.optJSONArray("steps");
            for (int i = 0; steps != null && i < steps.length(); i++) {
                JSONObject st = steps.optJSONObject(i);
                long at = stepFireTime(st);
                if (at < 0 || sent.contains(stepKey(link, st))) continue;
                if (next < 0 || at < next) next = at;
            }
        }
        if (next < 0) {
            js.cancel(jobId);
            return;
        }
        PersistableBundle extras = new PersistableBundle();
        extras.putLong("linkId", id);
        extras.putInt("steps", 1);
        JobInfo.Builder b = new JobInfo.Builder(jobId, new ComponentName(context, ReminderJobService.class))
                .setPersisted(true)
                .setExtras(extras)
                .setMinimumLatency(Math.max(0, next - System.currentTimeMillis()));
        try {
            js.schedule(b.build());
        } catch (RuntimeException ignored) {
            // best effort
        }
    }

    /** 9:00 the day before an unfinished step's date; -1 when done, undated or already too late. */
    static long stepFireTime(JSONObject st) {
        if (st == null || st.optInt("d") == 1) return -1;
        long due = dueMillis(st.optString("due", ""));
        if (due < 0 || daysLeft(due) < 1) return -1;
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(due);
        c.add(Calendar.DAY_OF_MONTH, -1);
        c.set(Calendar.HOUR_OF_DAY, 9);
        return c.getTimeInMillis();
    }

    static long dueMillis(String due) {
        if (due == null || !due.matches("\\d{4}-\\d{2}-\\d{2}")) return -1;
        Calendar c = Calendar.getInstance();
        c.clear();
        c.set(Integer.parseInt(due.substring(0, 4)), Integer.parseInt(due.substring(5, 7)) - 1,
                Integer.parseInt(due.substring(8, 10)), 0, 0, 0);
        return c.getTimeInMillis();
    }

    private static String stepKey(JSONObject link, JSONObject st) {
        return link.optString("uid", String.valueOf(link.optLong("id"))) + "|" + st.optString("due") + "|" + st.optString("t");
    }

    private static Set<String> sent(Context context) {
        return new HashSet<>(context.getSharedPreferences(SENT_PREFS, Context.MODE_PRIVATE)
                .getStringSet("sent", new HashSet<String>()));
    }

    /** Notifies the steps due tomorrow that have not been notified yet, then schedules the next one. */
    static void fireSteps(Context context, long linkId) {
        Db db = Db.get(context);
        JSONObject link = db.getLink(linkId);
        if (link == null) return;
        Set<String> sent = sent(context);
        JSONArray steps = link.optJSONArray("steps");
        StringBuilder body = new StringBuilder();
        String first = null;
        int count = 0;
        long now = System.currentTimeMillis();
        for (int i = 0; steps != null && i < steps.length(); i++) {
            JSONObject st = steps.optJSONObject(i);
            long at = stepFireTime(st);
            String key = st == null ? null : stepKey(link, st);
            if (at < 0 || at > now + 60_000 || sent.contains(key)) continue;
            sent.add(key);
            count++;
            if (first == null) first = st.optString("t");
            if (body.length() > 0) body.append('\n');
            body.append("• ").append(st.optString("t"));
        }
        if (count > 0 && link.optLong("archived") != 1 && link.isNull("completed_at")) {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                ensureChannel(context, nm);
                String opp = link.isNull("title") ? UrlUtil.domain(link.optString("url")) : link.optString("title");
                String title = count == 1 ? "Tomorrow: " + first : count + " steps due tomorrow";
                Intent open = new Intent(context, MainActivity.class);
                open.putExtra(MainActivity.EXTRA_ROUTE, "#/link/" + linkId);
                open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                PendingIntent pi = PendingIntent.getActivity(context, (int) (STEP_NOTE_BASE + linkId), open,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                Notification.Builder nb = Build.VERSION.SDK_INT >= 26
                        ? new Notification.Builder(context, CHANNEL)
                        : new Notification.Builder(context);
                nb.setSmallIcon(R.drawable.ic_notify)
                        .setContentTitle(title)
                        .setContentText(opp)
                        .setStyle(new Notification.BigTextStyle().bigText((count == 1 ? "" : body + "\n") + opp))
                        .setContentIntent(pi)
                        .setAutoCancel(true)
                        .setColor(0xFF2446E0);
                try {
                    nm.notify((int) (STEP_NOTE_BASE + linkId), nb.build());
                } catch (SecurityException ignored) {
                    // notifications not allowed
                }
            }
        }
        context.getSharedPreferences(SENT_PREFS, Context.MODE_PRIVATE).edit().putStringSet("sent", sent).apply();
        scheduleSteps(context, link);
    }

    /** When the reminder should fire, or -1 when there is nothing to remind about. */
    static long fireTime(JSONObject link) {
        if (link.isNull("deadline_at")) return -1;
        int days = (int) link.optLong("remind_days");
        if (days <= 0 || link.optLong("reminded") == 1 || link.optLong("archived") == 1 || !link.isNull("completed_at")) return -1;
        long deadline = link.optLong("deadline_at");
        if (deadline <= System.currentTimeMillis()) return -1;
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(deadline);
        c.add(Calendar.DAY_OF_MONTH, -days);
        c.set(Calendar.HOUR_OF_DAY, 9);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }

    /** Shows the notification for a link if it is still due, then marks it as sent. */
    static void fire(Context context, long linkId) {
        Db db = Db.get(context);
        JSONObject link = db.getLink(linkId);
        if (link == null || link.isNull("deadline_at") || link.optLong("remind_days") <= 0
                || link.optLong("reminded") == 1 || link.optLong("archived") == 1 || !link.isNull("completed_at")) {
            return;
        }
        long deadline = link.optLong("deadline_at");
        if (deadline <= System.currentTimeMillis()) return;

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        ensureChannel(context, nm);

        String title = link.isNull("title") ? UrlUtil.domain(link.optString("url")) : link.optString("title");
        int left = daysLeft(deadline);
        String when = left <= 0 ? "Deadline today" : left == 1 ? "Deadline tomorrow" : "Deadline in " + left + " days";

        Intent open = new Intent(context, MainActivity.class);
        open.putExtra(MainActivity.EXTRA_ROUTE, "#/link/" + linkId);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(context, (int) linkId, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder nb = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(context, CHANNEL)
                : new Notification.Builder(context);
        nb.setSmallIcon(R.drawable.ic_notify)
                .setContentTitle(when)
                .setContentText(title)
                .setStyle(new Notification.BigTextStyle().bigText(title))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setColor(0xFF2446E0);
        try {
            nm.notify((int) (JOB_BASE + linkId), nb.build());
        } catch (SecurityException ignored) {
            // Notifications not allowed; the deadline still shows in the app.
        }
        ContentValues v = new ContentValues();
        v.put("reminded", 1);
        db.updateLink(linkId, v);
    }

    static void ensureChannel(Context context, NotificationManager nm) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Deadline reminders",
                NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription("Reminders before saved opportunities close");
        nm.createNotificationChannel(ch);
    }

    /** Calendar days from today to the deadline's day (0 = today). */
    static int daysLeft(long deadline) {
        Calendar a = Calendar.getInstance();
        a.set(Calendar.HOUR_OF_DAY, 0);
        a.set(Calendar.MINUTE, 0);
        a.set(Calendar.SECOND, 0);
        a.set(Calendar.MILLISECOND, 0);
        Calendar b = Calendar.getInstance();
        b.setTimeInMillis(deadline);
        b.set(Calendar.HOUR_OF_DAY, 0);
        b.set(Calendar.MINUTE, 0);
        b.set(Calendar.SECOND, 0);
        b.set(Calendar.MILLISECOND, 0);
        return (int) Math.round((b.getTimeInMillis() - a.getTimeInMillis()) / (double) DAY);
    }
}
