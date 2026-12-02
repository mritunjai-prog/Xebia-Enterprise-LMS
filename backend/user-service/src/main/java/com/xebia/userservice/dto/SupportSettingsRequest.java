package com.xebia.userservice.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Size;

/** Admin-configurable support contact shown on the Login page (₹0, no OTP/SMS). */
public record SupportSettingsRequest(
        @Email @Size(max = 190) String supportEmail,
        @Size(max = 40) String supportPhone,
        @Size(max = 40) String supportWhatsapp,
        @Size(max = 500) String note) {}
