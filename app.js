$(function () {
  const STORAGE_KEY = "booking_futsal_bookings";
  const $date = $("#booking-date");
  const $courts = $("#courts-container");
  const $filters = $(".filter-chip");
  const $summary = $("#booking-summary");
  let courts = [];
  let selectedSurface = "Semua";
  let selectedCourtId = null;
  let selectedSlots = new Set();

  function getLocalDate() {
    const now = new Date();
    const offset = now.getTimezoneOffset();
    return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (character) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[character];
    });
  }

  function readStoredBookings() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) {
        return [];
      }

      const bookings = JSON.parse(saved);
      if (!Array.isArray(bookings)) {
        throw new TypeError("Data booking di localStorage harus berupa array.");
      }
      return bookings;
    } catch (error) {
      console.error("Tidak dapat membaca booking tersimpan dari localStorage.", error);
      return [];
    }
  }

  function getBookedSlots(court, date, storedBookings) {
    const fromData = court.booked_slots && Array.isArray(court.booked_slots[date])
      ? court.booked_slots[date]
      : [];
    const fromStorage = storedBookings
      .filter(function (booking) {
        return String(booking.lapangan_id) === String(court.id) && booking.tanggal === date;
      })
      .reduce(function (slots, booking) {
        return slots.concat(Array.isArray(booking.jam) ? booking.jam : [booking.jam]);
      }, []);

    return new Set(fromData.concat(fromStorage).map(String));
  }

  function formatCurrency(amount) {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0
    }).format(amount);
  }

  function getBookingTimes(booking) {
    return Array.isArray(booking.jam) ? booking.jam : [booking.jam];
  }

  function getPaymentLabel(method) {
    return method === "dp_50" ? "DP 50%" : "Lunas";
  }

  function updateHistoryBadge(bookings) {
    const count = bookings.length;
    $(".history-count").text(count).attr("aria-label", count + " reservasi");
  }

  function showModal(selector) {
    const $modal = $(selector);
    $modal.prop("hidden", false);
    $("body").addClass("modal-open");
    const $focusTarget = $modal.find("input:not([type=checkbox]), select, button").filter(":visible").first();
    if ($focusTarget.length) {
      $focusTarget.trigger("focus");
    }
  }

  function hideModal($modal) {
    $modal.prop("hidden", true);
    if (!$(".modal-backdrop:not([hidden])").length) {
      $("body").removeClass("modal-open");
    }
  }

  function showTicket(booking) {
    $("#ticket-code").text(booking.booking_code);
    $("#ticket-customer").text(booking.customer_name);
    $("#ticket-team").text(booking.team_name);
    $("#ticket-court").text(booking.lapangan);
    $("#ticket-date").text(booking.tanggal);
    $("#ticket-time").text(getBookingTimes(booking).join(", "));
    $("#ticket-payment").text(getPaymentLabel(booking.payment_method));
    $("#ticket-total").text(formatCurrency(booking.total));
    $("#ticket-due").text(formatCurrency(booking.amount_due));
    showModal("#ticket-modal");
  }

  function renderBookingHistory(bookings) {
    if (!bookings.length) {
      $("#history-list")
        .removeClass("has-bookings")
        .html([
          '<span class="history-empty-icon" aria-hidden="true">',
          '<svg viewBox="0 0 48 48" fill="none"><path d="M12 8h19l7 7v25H12a3 3 0 0 1-3-3V11a3 3 0 0 1 3-3Z" stroke="currentColor" stroke-width="2"/>',
          '<path d="M30 8v8h8M17 24h16M17 30h12" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
          "</span>",
          "<h3>Belum ada booking</h3>",
          "<p>E-Ticket dan detail pesananmu akan tampil di sini setelah booking berhasil.</p>"
        ].join(""));
      return;
    }

    const historyItems = bookings.map(function (booking) {
      const times = getBookingTimes(booking).filter(Boolean).join(", ");
      return [
        '<article class="history-booking">',
        '<div class="history-booking-heading"><strong>' + escapeHtml(booking.booking_code) + "</strong>",
        "<span>" + escapeHtml(booking.tanggal) + "</span></div>",
        "<p>" + escapeHtml(booking.lapangan) + " · " + escapeHtml(times) + "<br>",
        escapeHtml(booking.customer_name) + " / " + escapeHtml(booking.team_name) + "<br>",
        "WhatsApp: " + escapeHtml(booking.whatsapp) + "<br>",
        escapeHtml(getPaymentLabel(booking.payment_method)) + " · Tagihan " + escapeHtml(formatCurrency(booking.amount_due)) + "</p>",
        '<p class="history-booking-total">Total: ' + escapeHtml(formatCurrency(booking.total)) + "</p>",
        '<div class="history-booking-actions">',
        '<button class="history-action view-ticket" type="button" data-booking-code="' + escapeHtml(booking.booking_code) + '">Lihat E-Ticket</button>',
        '<button class="history-action cancel-booking" type="button" data-booking-code="' + escapeHtml(booking.booking_code) + '">Batalkan</button>',
        "</div></article>"
      ].join("");
    }).join("");

    $("#history-list").addClass("has-bookings").html(historyItems);
  }

  function generateBookingCode(bookings) {
    let code;
    do {
      code = "FTS-" + String(Math.floor(100000 + Math.random() * 900000));
    } while (bookings.some(function (booking) {
      return booking.booking_code === code;
    }));
    return code;
  }

  function showFormMessage(message, isError) {
    $("#booking-form-message")
      .text(message)
      .toggleClass("is-error", Boolean(isError));
  }

  function getPrice(court, hour) {
    return hour >= 18 ? court.harga_malam : court.harga_siang;
  }

  function getTimeSlots() {
    return Array.from({ length: 16 }, function (_, index) {
      return String(index + 8).padStart(2, "0") + ":00";
    });
  }

  function renderCourt(court, date, storedBookings) {
    const bookedSlots = getBookedSlots(court, date, storedBookings);
    const facilities = court.fasilitas.map(function (facility) {
      return '<span class="court-facility">' + escapeHtml(facility) + "</span>";
    }).join("");
    const slots = getTimeSlots().map(function (time) {
      const booked = bookedSlots.has(time);
      const selected = String(selectedCourtId) === String(court.id) && selectedSlots.has(time);
      const price = formatCurrency(getPrice(court, Number(time.slice(0, 2))));
      return [
        '<button class="time-slot' + (booked ? " is-booked" : "") + (selected ? " is-selected" : "") + '" type="button"',
        ' data-court-id="' + escapeHtml(court.id) + '"',
        ' data-time="' + escapeHtml(time) + '"',
        ' aria-pressed="' + selected + '"',
        booked ? " disabled aria-label=\"" + escapeHtml(time) + ", Booked\"" : "",
        '><span class="slot-time">' + escapeHtml(time) + "</span>",
        '<span class="slot-label">' + (booked ? "Booked" : price) + "</span></button>"
      ].join("");
    }).join("");

    return [
      '<article class="court-card">',
      '<div class="court-image-wrap">',
      '<img class="court-image" src="' + escapeHtml(court.gambar) + '" alt="' + escapeHtml(court.nama) + '" loading="lazy">',
      '<span class="court-surface">' + escapeHtml(court.jenis_lantai) + "</span>",
      "</div>",
      '<div class="court-content">',
      '<div class="court-heading"><div><h3>' + escapeHtml(court.nama) + "</h3>",
      '<p class="court-size">' + escapeHtml(court.ukuran) + "</p></div>",
      '<span class="court-price">' + formatCurrency(court.harga_siang) + '<small>/jam</small></span></div>',
      '<div class="court-facilities">' + facilities + "</div>",
      '<div class="court-slots-heading"><h4>Pilih jam</h4><span>08:00 – 23:00</span></div>',
      '<div class="time-slots">' + slots + "</div>",
      "</div></article>"
    ].join("");
  }

  function updateSummary() {
    const selectedCourt = courts.find(function (court) {
      return String(court.id) === String(selectedCourtId);
    });
    const hasSelection = Boolean(selectedCourt && selectedSlots.size);
    let total = 0;
    const times = Array.from(selectedSlots).sort();

    if (hasSelection) {
      total = times.reduce(function (sum, time) {
        return sum + getPrice(selectedCourt, Number(time.slice(0, 2)));
      }, 0);
    }

    $("#summary-court").text(hasSelection ? selectedCourt.nama : "Belum dipilih");
    $("#summary-time").text(hasSelection ? times.join(", ") + " (" + times.length + " jam)" : "Belum dipilih");
    $("#summary-total").text(formatCurrency(total));
    $summary.find(".summary-empty").toggleClass("is-hidden", hasSelection);
    $summary.find(".primary-button").prop("disabled", !hasSelection);
    $summary.stop(true).animate({ opacity: 0.72 }, 90).animate({ opacity: 1 }, 180);
  }

  function syncSelectedSlotStyles() {
    $courts.find(".time-slot").removeClass("is-selected").attr("aria-pressed", "false");
    $courts.find(".time-slot").each(function () {
      const $slot = $(this);
      const selected = String($slot.attr("data-court-id")) === String(selectedCourtId)
        && selectedSlots.has($slot.attr("data-time"));
      if (selected) {
        $slot.addClass("is-selected").attr("aria-pressed", "true");
      }
    });
  }

  function renderCourts() {
    const date = $date.val();
    const storedBookings = readStoredBookings();
    const visibleCourts = courts.filter(function (court) {
      return selectedSurface === "Semua" || court.jenis_lantai === selectedSurface;
    });

    if (!visibleCourts.length) {
      $courts.html('<div class="empty-state"><h3>Tidak ada lapangan untuk filter ini</h3><p>Pilih jenis lantai lain untuk melihat ketersediaan.</p></div>');
      return;
    }
    $courts.html(visibleCourts.map(function (court) {
      return renderCourt(court, date, storedBookings);
    }).join(""));
  }

  function loadCourts() {
    $courts.attr("aria-busy", "true").html('<div class="loading-state" role="status">Memuat lapangan dan jadwal...</div>');

    $.ajax({
      url: "lapangan.json",
      method: "GET",
      dataType: "json",
      cache: false
    })
      .done(function (data) {
        if (!Array.isArray(data)) {
          $courts.html('<div class="load-error" role="alert">Format data lapangan tidak valid.</div>');
          console.error("Data lapangan harus berupa array.");
          return;
        }
        courts = data;
        renderCourts();
      })
      .fail(function (xhr, status, error) {
        console.error("Gagal memuat lapangan.json.", status, error);
        $courts.html('<div class="load-error" role="alert">Data lapangan gagal dimuat. Coba muat ulang halaman.</div>');
      })
      .always(function () {
        $courts.attr("aria-busy", "false");
      });
  }

  $date.val(getLocalDate());
  $filters.on("click", function () {
    selectedSurface = $(this).text().trim();
    $filters.removeClass("is-active").attr("aria-pressed", "false");
    $(this).addClass("is-active").attr("aria-pressed", "true");
    renderCourts();
  });

  $courts.on("click", ".time-slot:not(:disabled)", function () {
    const $slot = $(this);
    const courtId = $slot.attr("data-court-id");
    const time = $slot.attr("data-time");

    if (String(selectedCourtId) !== String(courtId)) {
      selectedCourtId = courtId;
      selectedSlots = new Set([time]);
    } else if (selectedSlots.has(time)) {
      selectedSlots.delete(time);
      if (!selectedSlots.size) {
        selectedCourtId = null;
      }
    } else {
      selectedSlots.add(time);
    }

    syncSelectedSlotStyles();
    updateSummary();
  });

  $date.on("change", function () {
    selectedCourtId = null;
    selectedSlots.clear();
    updateSummary();
    loadCourts();
  });

  $("#open-booking-modal").on("click", function () {
    if (!selectedCourtId || !selectedSlots.size) {
      return;
    }
    showFormMessage("Simulasi ini mengirim nama, tim, WhatsApp, jadwal, dan pembayaran ke JSONPlaceholder.", false);
    showModal("#booking-modal");
  });

  $(".booking-form").on("submit", function (event) {
    event.preventDefault();

    const selectedCourt = courts.find(function (court) {
      return String(court.id) === String(selectedCourtId);
    });
    if (!selectedCourt || !selectedSlots.size) {
      showFormMessage("Pilih slot lapangan terlebih dahulu.", true);
      return;
    }

    const form = this;
    const paymentMethod = form.elements["payment-method"].value;
    const total = Array.from(selectedSlots).reduce(function (sum, time) {
      return sum + getPrice(selectedCourt, Number(time.slice(0, 2)));
    }, 0);
    const bookings = readStoredBookings();
    const booking = {
      booking_code: generateBookingCode(bookings),
      lapangan_id: String(selectedCourt.id),
      lapangan: selectedCourt.nama,
      jenis_lantai: selectedCourt.jenis_lantai,
      tanggal: $date.val(),
      jam: Array.from(selectedSlots).sort(),
      customer_name: form.elements["customer-name"].value.trim(),
      team_name: form.elements["team-name"].value.trim(),
      whatsapp: form.elements.whatsapp.value.trim(),
      payment_method: paymentMethod,
      total: total,
      amount_due: paymentMethod === "dp_50" ? Math.ceil(total / 2) : total,
      created_at: new Date().toISOString()
    };
    const requestPayload = {
      title: "Booking futsal " + booking.booking_code,
      body: JSON.stringify(booking),
      userId: 1
    };
    const $submit = $(form).find(".booking-submit");

    $submit.prop("disabled", true).addClass("is-loading");
    $submit.find(".button-label").text("Memproses...");
    $submit.find(".loading-spinner").prop("hidden", false);
    showFormMessage("Mengirim booking untuk simulasi checkout...", false);

    $.ajax({
      url: "https://jsonplaceholder.typicode.com/posts",
      type: "POST",
      contentType: "application/json; charset=UTF-8",
      dataType: "json",
      data: JSON.stringify(requestPayload)
    })
      .done(function () {
        const savedBookings = readStoredBookings();
        savedBookings.unshift(booking);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(savedBookings));
        } catch (error) {
          console.error("Checkout berhasil, tetapi booking gagal disimpan di localStorage.", error);
          showFormMessage("Checkout diterima, tetapi booking tidak dapat disimpan di perangkat ini. Jangan tutup halaman dan coba lagi.", true);
          return;
        }

        updateHistoryBadge(savedBookings);
        selectedCourtId = null;
        selectedSlots.clear();
        updateSummary();
        renderCourts();
        form.reset();
        hideModal($("#booking-modal"));
        showTicket(booking);
      })
      .fail(function (xhr, status, error) {
        console.error("Simulasi checkout gagal.", status, error);
        showFormMessage("Booking gagal dikirim. Periksa koneksi lalu coba lagi.", true);
      })
      .always(function () {
        $submit.prop("disabled", false).removeClass("is-loading");
        $submit.find(".button-label").text("Konfirmasi Booking");
        $submit.find(".loading-spinner").prop("hidden", true);
      });
  });

  $(".history-button").on("click", function () {
    const bookings = readStoredBookings();
    updateHistoryBadge(bookings);
    renderBookingHistory(bookings);
    showModal("#history-modal");
  });

  $("#history-list").on("click", ".view-ticket", function () {
    const code = $(this).attr("data-booking-code");
    const booking = readStoredBookings().find(function (item) {
      return item.booking_code === code;
    });
    if (booking) {
      showTicket(booking);
    }
  });

  $("#history-list").on("click", ".cancel-booking", function () {
    const code = $(this).attr("data-booking-code");
    if (!window.confirm("Batalkan booking " + code + "? Slot akan dibuka kembali.")) {
      return;
    }

    const bookings = readStoredBookings();
    const remainingBookings = bookings.filter(function (booking) {
      return booking.booking_code !== code;
    });
    if (remainingBookings.length === bookings.length) {
      return;
    }

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(remainingBookings));
    } catch (error) {
      console.error("Booking gagal dibatalkan di localStorage.", error);
      $("#history-list").prepend('<p class="form-notice is-error" role="alert">Pembatalan gagal disimpan. Coba lagi.</p>');
      return;
    }

    updateHistoryBadge(remainingBookings);
    renderBookingHistory(remainingBookings);
    renderCourts();
  });

  $(".modal-close").on("click", function () {
    hideModal($(this).closest(".modal-backdrop"));
  });

  $(".modal-backdrop").on("click", function (event) {
    if (event.target === this) {
      hideModal($(this));
    }
  });

  $(document).on("keydown", function (event) {
    if (event.key === "Escape") {
      const $openModal = $(".modal-backdrop:not([hidden])").last();
      if ($openModal.length) {
        hideModal($openModal);
      }
    }
  });

  updateHistoryBadge(readStoredBookings());
  loadCourts();
});
