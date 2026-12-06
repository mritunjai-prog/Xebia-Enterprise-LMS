package com.xebia.userservice.dto;

import jakarta.validation.constraints.NotNull;

/** Admin activate/suspend toggle. */
public record UserStatusRequest(@NotNull Boolean active) {}