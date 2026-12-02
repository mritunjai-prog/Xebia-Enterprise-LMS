package com.xebia.userservice.service;

import com.xebia.userservice.model.Notification;
import com.xebia.userservice.repository.NotificationRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class NotificationService {

    @Autowired
    private NotificationRepository notificationRepository;

    public List<Notification> getAll() {
        return notificationRepository.findAll();
    }

    /** Recipient-scoped read: only notifications visible to the caller. */
    public List<Notification> getScoped(Set<String> visibleRecipientIds, boolean seeEverything) {
        return notificationRepository.findAll().stream()
                .filter(n -> seeEverything || isVisible(n, visibleRecipientIds))
                .collect(Collectors.toList());
    }

    /**
     * Full-list sync, ownership-safe: only rows whose recipientId is visible
     * to the caller are upserted/deleted. A student can never overwrite
     * another user's (or a broadcast the caller cannot see) notifications.
     */
    @Transactional
    public List<Notification> syncScoped(List<Notification> incoming, Set<String> visibleRecipientIds, boolean seeEverything) {
        if (incoming == null) {
            incoming = List.of();
        }
        List<Notification> allowed = incoming.stream()
                .filter(n -> seeEverything
                        || (n.getRecipientId() != null && visibleRecipientIds.contains(n.getRecipientId())))
                .collect(Collectors.toList());

        Set<String> incomingIds = allowed.stream()
                .map(Notification::getId)
                .collect(Collectors.toCollection(HashSet::new));

        List<Notification> toDelete = notificationRepository.findAll().stream()
                .filter(existing -> seeEverything || isVisible(existing, visibleRecipientIds))
                .filter(existing -> !incomingIds.contains(existing.getId()))
                .collect(Collectors.toList());
        if (!toDelete.isEmpty()) {
            notificationRepository.deleteAll(toDelete);
        }

        return notificationRepository.saveAll(allowed);
    }

    private boolean isVisible(Notification n, Set<String> visibleRecipientIds) {
        String recipient = n.getRecipientId();
        if (recipient == null || "all".equalsIgnoreCase(recipient)) {
            return true; // platform-wide broadcast
        }
        return visibleRecipientIds.contains(recipient);
    }
}