<?php
/**
 * Plugin Name: Cozy Bookings (deliberately unsafe sample)
 * Description: A made-up booking plugin with planted security bugs. Never install it on a real site.
 * Version: 1.0.0
 */

defined('ABSPATH') || exit;

require __DIR__ . '/includes/guard.php';
require __DIR__ . '/includes/ajax.php';
require __DIR__ . '/includes/uploads.php';
require __DIR__ . '/includes/rest.php';
require __DIR__ . '/includes/admin-page.php';

register_activation_hook(__FILE__, function () {
    global $wpdb;
    require_once ABSPATH . 'wp-admin/includes/upgrade.php';
    dbDelta("CREATE TABLE {$wpdb->prefix}cozy_bookings (
        id bigint unsigned NOT NULL AUTO_INCREMENT,
        guest varchar(120) NOT NULL,
        email varchar(190) NOT NULL,
        slot datetime NOT NULL,
        note text NOT NULL,
        PRIMARY KEY  (id)
    ) {$wpdb->get_charset_collate()};");
    add_option('cozy_opening_hours', '9:00-17:00');
});
