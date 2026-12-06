package com.xebia.userservice.repository;

import com.xebia.userservice.model.PasswordResetAudit;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface PasswordResetAuditRepository extends JpaRepository<PasswordResetAudit, String> {
    List<PasswordResetAudit> findTop50ByOrderByCreatedAtDesc();
}
