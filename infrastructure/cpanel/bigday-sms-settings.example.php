<?php
// Settings of the SMS relay. Save as bigday-sms-settings.php in the cPanel home folder, ABOVE public_html, with permissions 0600.
// Keep the single quotes. In a value, write \' for ' and \\ for \.
return [
    'relay_key' => '',   // the same as SMS_RELAY_KEY on the hosting page, 32 characters or more
    'username' => '',
    'password' => '',
    'sender_id' => '',
    'template_id' => '',
    'entity_id' => '',   // SmartPing's JSON document does not list it. Fill it in only if SmartPing asks for it
    // Exactly the approved DLT template, with {code} for the code.
    'text' => '{code} is your sign-in OTP. For your security, don\'t share it. ARS will never contact you to ask for this OTP.-ARS STEELS',
];
